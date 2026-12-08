import { beforeEach, describe, expect, it } from 'vitest';
import { makeOrderUseCases } from '../../../src/application/use-cases/orders.js';
import type { OrderUseCases } from '../../../src/application/ports/in.js';
import type { OrderRepository } from '../../../src/application/ports/out.js';
import { err } from '../../../src/domain/shared/result.js';
import { InMemoryEventPublisher } from '../../../src/adapters/out/events/in-memory-event-publisher.js';
import { InMemoryOrderRepository } from '../../../src/adapters/out/persistence/in-memory-order-repository.js';
import { fixedClock, keyboard, mouse, sequentialIds } from '../../support/fakes.js';

let orders: InMemoryOrderRepository;
let events: InMemoryEventPublisher;
let clock: ReturnType<typeof fixedClock>;
let useCases: OrderUseCases;

beforeEach(() => {
  orders = new InMemoryOrderRepository();
  events = new InMemoryEventPublisher();
  clock = fixedClock();
  useCases = makeOrderUseCases({ orders, events, clock, ids: sequentialIds() });
});

describe('order use cases', () => {
  it('creates, stores and announces an order', async () => {
    const result = await useCases.createOrder({ customerId: 'c-1', items: [keyboard, mouse] });
    expect(result.ok && result.value.id).toBe('order-1');
    expect(await orders.findById('order-1')).toMatchObject({ status: 'pending', totalCents: 22880 });
    expect(events.published.map((e) => e.type)).toEqual(['order.created']);
  });

  it('does not store or publish anything when the domain says no', async () => {
    const result = await useCases.createOrder({ customerId: 'c-1', items: [] });
    expect(!result.ok && result.error.type).toBe('order.empty');
    expect((await orders.list({ limit: 10, offset: 0 })).total).toBe(0);
    expect(events.published).toEqual([]);
  });

  it('confirms and cancels, publishing one event per change', async () => {
    await useCases.createOrder({ customerId: 'c-1', items: [keyboard] });
    clock.advance(60_000);
    const confirmed = await useCases.confirmOrder('order-1');
    expect(confirmed.ok && confirmed.value).toMatchObject({ status: 'confirmed', version: 2 });
    const cancelled = await useCases.cancelOrder('order-1', 'customer request');
    expect(cancelled.ok && cancelled.value.status).toBe('cancelled');
    expect(events.published.map((e) => e.type)).toEqual(['order.created', 'order.confirmed', 'order.cancelled']);
  });

  it('reports unknown orders and forbidden transitions', async () => {
    expect(await useCases.getOrder('nope')).toEqual({ ok: false, error: { type: 'order.not_found', id: 'nope' } });
    expect(await useCases.confirmOrder('nope')).toEqual({ ok: false, error: { type: 'order.not_found', id: 'nope' } });

    await useCases.createOrder({ customerId: 'c-1', items: [keyboard] });
    await useCases.cancelOrder('order-1');
    const again = await useCases.confirmOrder('order-1');
    expect(!again.ok && again.error.type).toBe('order.invalid_transition');
  });

  it('does not publish when the save loses a concurrent write', async () => {
    const conflicting: OrderRepository = {
      save: async (order) => err({ type: 'order.conflict', id: order.id }),
      findById: (id) => orders.findById(id),
      list: (q) => orders.list(q),
    };
    const created = await useCases.createOrder({ customerId: 'c-1', items: [keyboard] });
    expect(created.ok).toBe(true);
    const racing = makeOrderUseCases({ orders: conflicting, events, clock, ids: sequentialIds() });

    expect(await racing.createOrder({ customerId: 'c-1', items: [keyboard] })).toMatchObject({
      ok: false,
      error: { type: 'order.conflict' },
    });
    expect(await racing.confirmOrder('order-1')).toMatchObject({ ok: false, error: { type: 'order.conflict' } });
    expect(events.published).toHaveLength(1);
  });

  it('lists and gets through the repository', async () => {
    await useCases.createOrder({ customerId: 'c-1', items: [keyboard] });
    await useCases.createOrder({ customerId: 'c-2', items: [mouse] });
    expect((await useCases.listOrders({ customerId: 'c-2', limit: 10, offset: 0 })).items.map((o) => o.id)).toEqual([
      'order-2',
    ]);
    expect((await useCases.getOrder('order-1')).ok).toBe(true);
  });
});
