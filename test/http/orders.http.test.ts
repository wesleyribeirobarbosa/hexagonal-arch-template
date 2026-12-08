import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../src/adapters/in/http/server.js';
import { makeOrderUseCases } from '../../src/application/use-cases/orders.js';
import { InMemoryEventPublisher } from '../../src/adapters/out/events/in-memory-event-publisher.js';
import { InMemoryOrderRepository } from '../../src/adapters/out/persistence/in-memory-order-repository.js';
import type { HealthIndicator } from '../../src/application/ports/out.js';
import { fixedClock, keyboard, mouse, sequentialIds } from '../support/fakes.js';

let app: FastifyInstance;
let database: HealthIndicator & { up: boolean };

beforeEach(async () => {
  const orders = new InMemoryOrderRepository();
  database = { name: 'database', up: true, check: async () => database.up };
  const useCases = makeOrderUseCases({
    orders,
    events: new InMemoryEventPublisher(),
    clock: fixedClock(),
    ids: sequentialIds(),
  });
  app = await buildServer({ useCases, health: [database] }, { logger: false });
});

afterEach(() => app.close());

const create = (body: unknown) => app.inject({ method: 'POST', url: '/orders', payload: body as object });

describe('HTTP adapter', () => {
  it('POST /orders creates an order and points to it', async () => {
    const res = await create({ customerId: 'c-1', items: [keyboard, mouse] });
    expect(res.statusCode).toBe(201);
    expect(res.headers.location).toBe('/orders/order-1');
    expect(res.json()).toMatchObject({
      id: 'order-1',
      status: 'pending',
      totalCents: 22880,
      createdAt: '2025-01-01T12:00:00.000Z',
      version: 1,
    });
  });

  it('answers 400 for a malformed body, with the failing fields', async () => {
    const res = await create({ customerId: 'c-1', items: [{ sku: 'KB-1', quantity: 'two', unitPriceCents: 10 }] });
    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json()).toMatchObject({ type: 'request.invalid', status: 400 });
    expect(res.json().errors.length).toBeGreaterThan(0);
  });

  it('answers 422 when the request is well formed but breaks a business rule', async () => {
    const res = await create({ customerId: 'c-1', items: [{ ...keyboard, sku: 'not valid!' }] });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ type: 'order.invalid_item', sku: 'NOT VALID!' });
  });

  it('GET /orders/:id and 404 problem details', async () => {
    await create({ customerId: 'c-1', items: [keyboard] });
    expect((await app.inject({ method: 'GET', url: '/orders/order-1' })).json().id).toBe('order-1');
    const missing = await app.inject({ method: 'GET', url: '/orders/nope' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ type: 'order.not_found', title: 'Order not found', status: 404, id: 'nope' });
  });

  it('confirm, cancel and 409 on a forbidden transition', async () => {
    await create({ customerId: 'c-1', items: [keyboard] });
    expect((await app.inject({ method: 'POST', url: '/orders/order-1/confirm' })).json().status).toBe('confirmed');
    const cancel = await app.inject({
      method: 'POST',
      url: '/orders/order-1/cancel',
      payload: { reason: 'changed my mind' },
    });
    expect(cancel.json().status).toBe('cancelled');
    const again = await app.inject({ method: 'POST', url: '/orders/order-1/confirm' });
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ type: 'order.invalid_transition', from: 'cancelled', to: 'confirmed' });
  });

  it('cancel works without a body', async () => {
    await create({ customerId: 'c-1', items: [keyboard] });
    expect((await app.inject({ method: 'POST', url: '/orders/order-1/cancel' })).statusCode).toBe(200);
  });

  it('GET /orders filters and paginates', async () => {
    await create({ customerId: 'c-1', items: [keyboard] });
    await create({ customerId: 'c-2', items: [mouse] });
    const res = await app.inject({ method: 'GET', url: '/orders?customerId=c-2&limit=5' });
    expect(res.json()).toMatchObject({ total: 1, limit: 5, offset: 0, items: [{ id: 'order-2' }] });
    expect((await app.inject({ method: 'GET', url: '/orders?limit=500' })).statusCode).toBe(400);
  });

  it('health: live always, ready follows the dependencies', async () => {
    expect((await app.inject({ method: 'GET', url: '/health/live' })).json()).toEqual({ status: 'ok' });
    expect((await app.inject({ method: 'GET', url: '/health/ready' })).json()).toEqual({
      status: 'ok',
      checks: { database: true },
    });
    database.up = false;
    const down = await app.inject({ method: 'GET', url: '/health/ready' });
    expect(down.statusCode).toBe(503);
    expect(down.json().status).toBe('unavailable');
  });

  it('serves the OpenAPI document', async () => {
    const res = await app.inject({ method: 'GET', url: '/docs/json' });
    expect(res.statusCode).toBe(200);
    expect(Object.keys(res.json().paths)).toEqual(
      expect.arrayContaining([
        '/orders',
        '/orders/{id}',
        '/orders/{id}/confirm',
        '/orders/{id}/cancel',
        '/health/ready',
      ]),
    );
  });

  it('turns unexpected failures into a 500 problem without leaking details', async () => {
    const broken = await buildServer(
      {
        useCases: {
          ...makeOrderUseCases({
            orders: new InMemoryOrderRepository(),
            events: new InMemoryEventPublisher(),
            clock: fixedClock(),
            ids: sequentialIds(),
          }),
          getOrder: async () => {
            throw new Error('database password is hunter2');
          },
        },
        health: [],
      },
      { logger: false },
    );
    const res = await broken.inject({ method: 'GET', url: '/orders/x' });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('hunter2');
    expect(
      (
        await broken.inject({
          method: 'POST',
          url: '/orders',
          headers: { 'content-type': 'application/json' },
          payload: '{bad',
        })
      ).statusCode,
    ).toBe(400);
    await broken.close();
  });
});
