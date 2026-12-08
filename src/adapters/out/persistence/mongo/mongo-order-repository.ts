import { MongoServerError, type Collection, type Db, type Filter } from 'mongodb';
import type { Order, OrderItem, OrderStatus } from '../../../../domain/order/order.js';
import { err, ok } from '../../../../domain/shared/result.js';
import type { HealthIndicator, ListQuery, OrderRepository } from '../../../../application/ports/out.js';

interface OrderDocument {
  _id: string;
  customerId: string;
  items: OrderItem[];
  status: OrderStatus;
  totalCents: number;
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

const DUPLICATE_KEY = 11000;

export class MongoOrderRepository implements OrderRepository, HealthIndicator {
  readonly name = 'mongodb';
  private readonly collection: Collection<OrderDocument>;

  constructor(private readonly db: Db) {
    this.collection = db.collection<OrderDocument>('orders');
  }

  /** Idempotent: safe to call on every start. */
  async ensureIndexes() {
    await this.collection.createIndexes([
      { key: { status: 1, createdAt: -1 } },
      { key: { customerId: 1, createdAt: -1 } },
    ]);
  }

  async save(order: Order) {
    const { id, ...rest } = order;
    const doc: OrderDocument = { _id: id, ...rest, items: [...order.items] };
    if (order.version === 1) {
      try {
        await this.collection.insertOne(doc);
        return ok(undefined);
      } catch (e) {
        if (e instanceof MongoServerError && e.code === DUPLICATE_KEY)
          return err({ type: 'order.conflict' as const, id });
        throw e;
      }
    }
    // Optimistic concurrency: only the writer that saw the previous version wins.
    const { _id, ...fields } = doc;
    const result = await this.collection.updateOne({ _id, version: order.version - 1 }, { $set: fields });
    return result.matchedCount === 1 ? ok(undefined) : err({ type: 'order.conflict' as const, id });
  }

  async findById(id: string) {
    const doc = await this.collection.findOne({ _id: id });
    return doc ? toOrder(doc) : null;
  }

  async list({ status, customerId, limit, offset }: ListQuery) {
    const filter: Filter<OrderDocument> = {};
    if (status) filter.status = status;
    if (customerId) filter.customerId = customerId;
    const [docs, total] = await Promise.all([
      this.collection.find(filter).sort({ createdAt: -1, _id: 1 }).skip(offset).limit(limit).toArray(),
      this.collection.countDocuments(filter),
    ]);
    return { items: docs.map(toOrder), total };
  }

  async check() {
    try {
      await this.db.command({ ping: 1 });
      return true;
    } catch {
      return false;
    }
  }
}

function toOrder({ _id, ...rest }: OrderDocument): Order {
  return { id: _id, ...rest };
}
