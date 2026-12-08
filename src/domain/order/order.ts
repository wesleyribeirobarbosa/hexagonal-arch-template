import { err, ok, type Result } from '../shared/result.js';
import type { OrderEvent } from './order-events.js';

export type OrderStatus = 'pending' | 'confirmed' | 'cancelled';

export interface OrderItem {
  readonly sku: string;
  readonly quantity: number;
  /** Money is kept in integer cents: no floating point rounding. */
  readonly unitPriceCents: number;
}

export interface Order {
  readonly id: string;
  readonly customerId: string;
  readonly items: readonly OrderItem[];
  readonly status: OrderStatus;
  readonly totalCents: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  /** Increases on every change. Repositories use it for optimistic concurrency. */
  readonly version: number;
}

export type OrderError =
  | { readonly type: 'order.invalid_customer' }
  | { readonly type: 'order.empty' }
  | { readonly type: 'order.too_many_items'; readonly max: number }
  | { readonly type: 'order.invalid_item'; readonly sku: string; readonly reason: string }
  | { readonly type: 'order.invalid_transition'; readonly from: OrderStatus; readonly to: OrderStatus };

/** A new state plus the events that explain how we got there. */
export interface Change {
  readonly order: Order;
  readonly events: readonly OrderEvent[];
}

export const MAX_ITEMS = 50;
export const MAX_QUANTITY = 1_000;

const SKU = /^[A-Z0-9][A-Z0-9-]{1,39}$/;

const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['cancelled'],
  cancelled: [],
};

export interface NewOrder {
  readonly id: string;
  readonly customerId: string;
  readonly items: readonly OrderItem[];
  readonly now: Date;
}

export function createOrder({ id, customerId, items, now }: NewOrder): Result<Change, OrderError> {
  if (customerId.trim() === '') return err({ type: 'order.invalid_customer' });
  if (items.length === 0) return err({ type: 'order.empty' });

  // The same SKU twice becomes one line with the quantities added up.
  const lines = new Map<string, OrderItem>();
  for (const item of items) {
    const sku = item.sku.trim().toUpperCase();
    const invalid = validateItem({ ...item, sku });
    if (invalid) return err(invalid);
    const previous = lines.get(sku);
    if (previous && previous.unitPriceCents !== item.unitPriceCents) {
      return err({ type: 'order.invalid_item', sku, reason: 'same SKU with two different prices' });
    }
    const quantity = (previous?.quantity ?? 0) + item.quantity;
    if (quantity > MAX_QUANTITY) {
      return err({ type: 'order.invalid_item', sku, reason: `quantity above ${MAX_QUANTITY}` });
    }
    lines.set(sku, { sku, quantity, unitPriceCents: item.unitPriceCents });
  }
  if (lines.size > MAX_ITEMS) return err({ type: 'order.too_many_items', max: MAX_ITEMS });

  const merged = [...lines.values()];
  const order: Order = {
    id,
    customerId: customerId.trim(),
    items: merged,
    status: 'pending',
    totalCents: merged.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0),
    createdAt: now,
    updatedAt: now,
    version: 1,
  };
  return ok({
    order,
    events: [
      {
        type: 'order.created',
        orderId: id,
        customerId: order.customerId,
        totalCents: order.totalCents,
        occurredAt: now,
      },
    ],
  });
}

export function confirmOrder(order: Order, now: Date): Result<Change, OrderError> {
  return transition(order, 'confirmed', now, { type: 'order.confirmed', orderId: order.id, occurredAt: now });
}

export function cancelOrder(order: Order, now: Date, reason: string | null = null): Result<Change, OrderError> {
  return transition(order, 'cancelled', now, { type: 'order.cancelled', orderId: order.id, reason, occurredAt: now });
}

function transition(order: Order, to: OrderStatus, now: Date, event: OrderEvent): Result<Change, OrderError> {
  if (!TRANSITIONS[order.status].includes(to)) {
    return err({ type: 'order.invalid_transition', from: order.status, to });
  }
  return ok({ order: { ...order, status: to, updatedAt: now, version: order.version + 1 }, events: [event] });
}

function validateItem(item: OrderItem): OrderError | null {
  const bad = (reason: string): OrderError => ({ type: 'order.invalid_item', sku: item.sku, reason });
  if (!SKU.test(item.sku)) return bad('SKU must be 2 to 40 characters: A-Z, 0-9 and dashes');
  if (!Number.isInteger(item.quantity) || item.quantity < 1) return bad('quantity must be a positive integer');
  if (item.quantity > MAX_QUANTITY) return bad(`quantity above ${MAX_QUANTITY}`);
  if (!Number.isInteger(item.unitPriceCents) || item.unitPriceCents < 0) {
    return bad('unit price must be a non-negative integer amount of cents');
  }
  return null;
}
