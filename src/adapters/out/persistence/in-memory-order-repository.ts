import type { Order } from '../../../domain/order/order.js';
import { err, ok } from '../../../domain/shared/result.js';
import type { HealthIndicator, OrderRepository } from '../../../application/ports/out.js';

/** Keeps orders in a Map. Default for local runs and tests; same contract as the Mongo adapter. */
export class InMemoryOrderRepository implements OrderRepository, HealthIndicator {
  readonly name = 'memory';
  private readonly rows = new Map<string, Order>();

  async save(order: Order) {
    const stored = this.rows.get(order.id);
    const expected = order.version - 1;
    if ((expected === 0 && stored) || (expected > 0 && stored?.version !== expected)) {
      return err({ type: 'order.conflict' as const, id: order.id });
    }
    this.rows.set(order.id, structuredClone(order));
    return ok(undefined);
  }

  async findById(id: string) {
    const order = this.rows.get(id);
    return order ? structuredClone(order) : null;
  }

  async list({ status, customerId, limit, offset }: Parameters<OrderRepository['list']>[0]) {
    const matches = [...this.rows.values()]
      .filter((o) => (status ? o.status === status : true) && (customerId ? o.customerId === customerId : true))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id));
    return { items: matches.slice(offset, offset + limit).map((o) => structuredClone(o)), total: matches.length };
  }

  async check() {
    return true;
  }
}
