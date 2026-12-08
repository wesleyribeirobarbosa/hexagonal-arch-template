import { describe, expect, it } from 'vitest';
import {
  cancelOrder,
  confirmOrder,
  createOrder,
  MAX_ITEMS,
  MAX_QUANTITY,
  type Order,
} from '../../../src/domain/order/order.js';
import { keyboard, mouse } from '../../support/fakes.js';

const now = new Date('2025-01-01T12:00:00.000Z');
const later = new Date('2025-01-01T13:00:00.000Z');

function newOrder(): Order {
  const result = createOrder({ id: 'o-1', customerId: 'c-1', items: [keyboard, mouse], now });
  if (!result.ok) throw new Error('expected a valid order');
  return result.value.order;
}

describe('createOrder', () => {
  it('creates a pending order, computes the total in cents and emits order.created', () => {
    const result = createOrder({ id: 'o-1', customerId: ' c-1 ', items: [keyboard, mouse], now });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.order).toMatchObject({
      id: 'o-1',
      customerId: 'c-1',
      status: 'pending',
      totalCents: 2 * 4990 + 12900,
      version: 1,
    });
    expect(result.value.events).toEqual([
      { type: 'order.created', orderId: 'o-1', customerId: 'c-1', totalCents: 22880, occurredAt: now },
    ]);
  });

  it('merges repeated SKUs and normalises them to upper case', () => {
    const result = createOrder({
      id: 'o-1',
      customerId: 'c-1',
      items: [keyboard, { ...keyboard, sku: 'kb-0042', quantity: 3 }],
      now,
    });
    expect(result.ok && result.value.order.items).toEqual([{ sku: 'KB-0042', quantity: 5, unitPriceCents: 4990 }]);
  });

  it.each([
    ['blank customer', { customerId: '  ' }, 'order.invalid_customer'],
    ['no items', { items: [] }, 'order.empty'],
    ['bad SKU', { items: [{ ...keyboard, sku: 'no spaces' }] }, 'order.invalid_item'],
    ['zero quantity', { items: [{ ...keyboard, quantity: 0 }] }, 'order.invalid_item'],
    ['fractional quantity', { items: [{ ...keyboard, quantity: 1.5 }] }, 'order.invalid_item'],
    ['quantity too large', { items: [{ ...keyboard, quantity: MAX_QUANTITY + 1 }] }, 'order.invalid_item'],
    [
      'merged quantity too large',
      {
        items: [
          { ...keyboard, quantity: MAX_QUANTITY },
          { ...keyboard, quantity: 1 },
        ],
      },
      'order.invalid_item',
    ],
    ['negative price', { items: [{ ...keyboard, unitPriceCents: -1 }] }, 'order.invalid_item'],
    ['price with decimals', { items: [{ ...keyboard, unitPriceCents: 49.9 }] }, 'order.invalid_item'],
    ['same SKU, two prices', { items: [keyboard, { ...keyboard, unitPriceCents: 1 }] }, 'order.invalid_item'],
    [
      'too many lines',
      { items: Array.from({ length: MAX_ITEMS + 1 }, (_, i) => ({ ...keyboard, sku: `SKU-${i}` })) },
      'order.too_many_items',
    ],
  ])('rejects %s', (_name, override, type) => {
    const result = createOrder({ id: 'o-1', customerId: 'c-1', items: [keyboard], now, ...override });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.type).toBe(type);
  });
});

describe('status changes', () => {
  it('confirms a pending order and bumps the version', () => {
    const result = confirmOrder(newOrder(), later);
    expect(result.ok && result.value.order).toMatchObject({ status: 'confirmed', version: 2, updatedAt: later });
    expect(result.ok && result.value.events).toEqual([{ type: 'order.confirmed', orderId: 'o-1', occurredAt: later }]);
  });

  it('cancels a pending or confirmed order, keeping the reason', () => {
    const pending = cancelOrder(newOrder(), later, 'out of stock');
    expect(pending.ok && pending.value.events[0]).toMatchObject({ type: 'order.cancelled', reason: 'out of stock' });

    const confirmed = confirmOrder(newOrder(), later);
    const cancelled = confirmed.ok && cancelOrder(confirmed.value.order, later);
    expect(cancelled && cancelled.ok && cancelled.value.order.status).toBe('cancelled');
  });

  it('does not allow leaving the cancelled state or confirming twice', () => {
    const cancelled = cancelOrder(newOrder(), later);
    if (!cancelled.ok) throw new Error('setup');
    expect(confirmOrder(cancelled.value.order, later)).toEqual({
      ok: false,
      error: { type: 'order.invalid_transition', from: 'cancelled', to: 'confirmed' },
    });
    expect(cancelOrder(cancelled.value.order, later).ok).toBe(false);

    const confirmed = confirmOrder(newOrder(), later);
    if (!confirmed.ok) throw new Error('setup');
    expect(confirmOrder(confirmed.value.order, later).ok).toBe(false);
  });

  it('never mutates the original order', () => {
    const order = newOrder();
    const snapshot = structuredClone(order);
    confirmOrder(order, later);
    expect(order).toEqual(snapshot);
  });
});
