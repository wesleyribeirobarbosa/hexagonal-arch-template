import type { Order, OrderStatus } from '../../domain/order/order.js';
import type { OrderEvent } from '../../domain/order/order-events.js';
import type { Result } from '../../domain/shared/result.js';

/*
 * Driven (outbound) ports: what the application needs from the outside world.
 * Adapters in src/adapters/out implement them; the application only sees these types.
 */

export type SaveError = { readonly type: 'order.conflict'; readonly id: string };

export interface OrderRepository {
  /**
   * Inserts version 1, or updates when the stored version is exactly `order.version - 1`.
   * Anything else is a concurrent write and returns `order.conflict`.
   */
  save(order: Order): Promise<Result<void, SaveError>>;
  findById(id: string): Promise<Order | null>;
  list(query: ListQuery): Promise<Page<Order>>;
}

export interface ListQuery {
  readonly status?: OrderStatus;
  readonly customerId?: string;
  readonly limit: number;
  readonly offset: number;
}

export interface Page<T> {
  readonly items: readonly T[];
  readonly total: number;
}

export interface EventPublisher {
  publish(events: readonly OrderEvent[]): Promise<void>;
}

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(): string;
}

/** Something the service depends on that can be up or down (database, broker...). */
export interface HealthIndicator {
  readonly name: string;
  check(): Promise<boolean>;
}
