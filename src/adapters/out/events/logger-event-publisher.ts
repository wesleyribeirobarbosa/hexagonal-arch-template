import type { Logger } from 'pino';
import type { OrderEvent } from '../../../domain/order/order-events.js';
import type { EventPublisher } from '../../../application/ports/out.js';

/**
 * Writes each event to the structured log. Swap it for a Kafka, RabbitMQ or SNS adapter
 * that implements the same EventPublisher port when the service needs a real broker.
 */
export class LoggerEventPublisher implements EventPublisher {
  constructor(private readonly logger: Logger) {}

  async publish(events: readonly OrderEvent[]) {
    for (const event of events) this.logger.info({ event }, `event ${event.type}`);
  }
}
