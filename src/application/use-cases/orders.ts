import * as domain from '../../domain/order/order.js';
import type { Change, Order, OrderError } from '../../domain/order/order.js';
import { err, ok, type Result } from '../../domain/shared/result.js';
import type { ApplicationError, OrderUseCases } from '../ports/in.js';
import type { Clock, EventPublisher, IdGenerator, OrderRepository } from '../ports/out.js';

export interface Dependencies {
  readonly orders: OrderRepository;
  readonly events: EventPublisher;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

/**
 * The use cases are plain functions closed over their ports. No framework, no decorators:
 * hand them fakes in a test, real adapters in src/container.ts.
 */
export function makeOrderUseCases({ orders, events, clock, ids }: Dependencies): OrderUseCases {
  // Save first, publish after: an event is never sent for a change that was not stored.
  async function commit(change: Change): Promise<Result<Order, ApplicationError>> {
    const saved = await orders.save(change.order);
    if (!saved.ok) return saved;
    await events.publish(change.events);
    return ok(change.order);
  }

  async function changeStatus(
    id: string,
    apply: (order: Order, now: Date) => Result<Change, OrderError>,
  ): Promise<Result<Order, ApplicationError>> {
    const order = await orders.findById(id);
    if (!order) return err({ type: 'order.not_found', id });
    const change = apply(order, clock.now());
    if (!change.ok) return change;
    return commit(change.value);
  }

  return {
    async createOrder(command) {
      const change = domain.createOrder({ id: ids.next(), ...command, now: clock.now() });
      if (!change.ok) return change;
      const saved = await orders.save(change.value.order);
      if (!saved.ok) return saved;
      await events.publish(change.value.events);
      return ok(change.value.order);
    },

    async getOrder(id) {
      const order = await orders.findById(id);
      return order ? ok(order) : err({ type: 'order.not_found', id });
    },

    listOrders: (query) => orders.list(query),

    confirmOrder: (id) => changeStatus(id, domain.confirmOrder),

    cancelOrder: (id, reason = null) => changeStatus(id, (order, now) => domain.cancelOrder(order, now, reason)),
  };
}
