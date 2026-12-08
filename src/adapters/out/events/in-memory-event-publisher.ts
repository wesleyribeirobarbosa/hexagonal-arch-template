import type { OrderEvent } from '../../../domain/order/order-events.js';
import type { EventPublisher } from '../../../application/ports/out.js';

/** Collects events in an array. Handy in tests to assert what was published. */
export class InMemoryEventPublisher implements EventPublisher {
  readonly published: OrderEvent[] = [];

  async publish(events: readonly OrderEvent[]) {
    this.published.push(...events);
  }
}
