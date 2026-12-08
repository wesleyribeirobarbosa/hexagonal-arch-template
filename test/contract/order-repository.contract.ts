import { beforeEach, describe, expect, it } from 'vitest';
import type { OrderRepository } from '../../src/application/ports/out.js';
import { cancelOrder, confirmOrder, createOrder, type Order } from '../../src/domain/order/order.js';
import { keyboard, mouse } from '../support/fakes.js';

/**
 * One behaviour, many adapters: every OrderRepository must pass this suite.
 * Add a new database adapter and run it through here to know it is a drop-in replacement.
 */
export function orderRepositoryContract(name: string, makeRepository: () => Promise<OrderRepository>) {
  describe(`OrderRepository contract: ${name}`, () => {
    let repo: OrderRepository;
    beforeEach(async () => {
      repo = await makeRepository();
    });

    const at = (minute: number) => new Date(Date.UTC(2025, 0, 1, 12, minute));
    function order(id: string, customerId = 'c-1', minute = 0): Order {
      const r = createOrder({ id, customerId, items: [keyboard, mouse], now: at(minute) });
      if (!r.ok) throw new Error('fixture');
      return r.value.order;
    }

    it('round-trips an order with dates and items intact', async () => {
      const original = order('o-1');
      expect((await repo.save(original)).ok).toBe(true);
      expect(await repo.findById('o-1')).toEqual(original);
      expect(await repo.findById('missing')).toBeNull();
    });

    it('rejects inserting the same id twice', async () => {
      await repo.save(order('o-1'));
      expect(await repo.save(order('o-1'))).toEqual({ ok: false, error: { type: 'order.conflict', id: 'o-1' } });
    });

    it('updates only from the previous version (optimistic concurrency)', async () => {
      const original = order('o-1');
      await repo.save(original);
      const confirmed = confirmOrder(original, at(5));
      const cancelled = cancelOrder(original, at(6));
      if (!confirmed.ok || !cancelled.ok) throw new Error('fixture');

      expect((await repo.save(confirmed.value.order)).ok).toBe(true);
      // Both changes started from version 1: the second writer must lose.
      expect(await repo.save(cancelled.value.order)).toEqual({
        ok: false,
        error: { type: 'order.conflict', id: 'o-1' },
      });
      expect((await repo.findById('o-1'))?.status).toBe('confirmed');
    });

    it('lists newest first, filters and paginates', async () => {
      await repo.save(order('o-1', 'c-1', 1));
      await repo.save(order('o-2', 'c-2', 2));
      await repo.save(order('o-3', 'c-1', 3));
      const confirmed = confirmOrder(order('o-3', 'c-1', 3), at(4));
      if (!confirmed.ok) throw new Error('fixture');
      await repo.save(confirmed.value.order);

      const all = await repo.list({ limit: 10, offset: 0 });
      expect(all.total).toBe(3);
      expect(all.items.map((o) => o.id)).toEqual(['o-3', 'o-2', 'o-1']);

      expect((await repo.list({ limit: 1, offset: 1 })).items.map((o) => o.id)).toEqual(['o-2']);
      expect((await repo.list({ customerId: 'c-1', limit: 10, offset: 0 })).items.map((o) => o.id)).toEqual([
        'o-3',
        'o-1',
      ]);
      const pending = await repo.list({ status: 'pending', limit: 10, offset: 0 });
      expect(pending.items.map((o) => o.id)).toEqual(['o-2', 'o-1']);
      expect(pending.total).toBe(2);
    });

    it('returns copies, so callers cannot change stored state by accident', async () => {
      await repo.save(order('o-1'));
      const loaded = (await repo.findById('o-1')) as { status: string };
      loaded.status = 'cancelled';
      expect((await repo.findById('o-1'))?.status).toBe('pending');
    });
  });
}
