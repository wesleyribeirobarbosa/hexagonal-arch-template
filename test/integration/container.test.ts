import { MongoMemoryServer } from 'mongodb-memory-server';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from '../../src/adapters/in/http/server.js';
import { loadEnv } from '../../src/config/env.js';
import { buildContainer } from '../../src/container.js';

/* The whole service wired as in production, driven through HTTP. */

const lines: string[] = [];
const logger = pino({ level: 'info' }, { write: (line: string) => void lines.push(line) });

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
});
afterAll(() => mongo?.stop());

describe.each([
  ['memory', () => loadEnv({ PERSISTENCE: 'memory' })],
  ['mongo', () => loadEnv({ PERSISTENCE: 'mongo', MONGO_URL: mongo.getUri(), MONGO_DB: 'e2e' })],
])('service with %s persistence', (_name, env) => {
  it('creates, confirms and reads back an order, logging the events', async () => {
    const container = await buildContainer(env(), logger);
    const app = await buildServer(container, { logger: false });

    const created = await app.inject({
      method: 'POST',
      url: '/orders',
      payload: { customerId: 'c-1', items: [{ sku: 'KB-0042', quantity: 1, unitPriceCents: 4990 }] },
    });
    expect(created.statusCode).toBe(201);
    const { id } = created.json();
    expect((await app.inject({ method: 'POST', url: `/orders/${id}/confirm` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/orders/${id}` })).json()).toMatchObject({
      status: 'confirmed',
      version: 2,
    });
    expect((await app.inject({ method: 'GET', url: '/health/ready' })).statusCode).toBe(200);
    expect(lines.some((l) => l.includes('order.confirmed') && l.includes(id))).toBe(true);

    await app.close();
    await container.close();
  });
});
