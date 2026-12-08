import { MongoClient } from 'mongodb';
import type { Logger } from 'pino';
import { makeOrderUseCases } from './application/use-cases/orders.js';
import type { HealthIndicator, OrderRepository } from './application/ports/out.js';
import type { OrderUseCases } from './application/ports/in.js';
import { LoggerEventPublisher } from './adapters/out/events/logger-event-publisher.js';
import { InMemoryOrderRepository } from './adapters/out/persistence/in-memory-order-repository.js';
import { MongoOrderRepository } from './adapters/out/persistence/mongo/mongo-order-repository.js';
import { systemClock, uuidGenerator } from './adapters/out/system/system.js';
import type { Env } from './config/env.js';

export interface Container {
  readonly useCases: OrderUseCases;
  readonly health: readonly HealthIndicator[];
  close(): Promise<void>;
}

/**
 * Composition root: the one place that knows every adapter and picks which one plugs into
 * each port. Changing the database or the broker is a change here, not in the core.
 */
export async function buildContainer(env: Env, logger: Logger): Promise<Container> {
  let orders: OrderRepository & HealthIndicator;
  let close = async () => {};

  if (env.PERSISTENCE === 'mongo') {
    const client = await new MongoClient(env.MONGO_URL as string).connect();
    const repository = new MongoOrderRepository(client.db(env.MONGO_DB));
    await repository.ensureIndexes();
    orders = repository;
    close = () => client.close();
    logger.info({ db: env.MONGO_DB }, 'persistence: mongodb');
  } else {
    orders = new InMemoryOrderRepository();
    logger.warn('persistence: in memory, data is lost on restart');
  }

  const useCases = makeOrderUseCases({
    orders,
    events: new LoggerEventPublisher(logger.child({ component: 'events' })),
    clock: systemClock,
    ids: uuidGenerator,
  });

  return { useCases, health: [orders], close };
}
