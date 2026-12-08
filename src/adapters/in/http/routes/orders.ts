import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { OrderUseCases } from '../../../../application/ports/in.js';
import { sendProblem } from '../problems.js';
import {
  CancelOrderBody,
  CreateOrderBody,
  ListOrdersQuery,
  OrderPageResponse,
  OrderParams,
  OrderResponse,
  Problem,
  toResponse,
} from '../schemas.js';

/** Driving adapter: HTTP in, use case call, HTTP out. No business rule lives here. */
export const orderRoutes =
  (useCases: OrderUseCases): FastifyPluginAsyncZod =>
  async (app) => {
    app.post(
      '/orders',
      {
        schema: {
          tags: ['orders'],
          summary: 'Create an order',
          body: CreateOrderBody,
          response: { 201: OrderResponse, 409: Problem, 422: Problem },
        },
      },
      async (request, reply) => {
        const result = await useCases.createOrder(request.body);
        if (!result.ok) return sendProblem(reply, result.error);
        return reply.code(201).header('location', `/orders/${result.value.id}`).send(toResponse(result.value));
      },
    );

    app.get(
      '/orders',
      {
        schema: {
          tags: ['orders'],
          summary: 'List orders, newest first',
          querystring: ListOrdersQuery,
          response: { 200: OrderPageResponse },
        },
      },
      async (request) => {
        const page = await useCases.listOrders(request.query);
        return {
          items: page.items.map(toResponse),
          total: page.total,
          limit: request.query.limit,
          offset: request.query.offset,
        };
      },
    );

    app.get(
      '/orders/:id',
      {
        schema: {
          tags: ['orders'],
          summary: 'Get an order',
          params: OrderParams,
          response: { 200: OrderResponse, 404: Problem },
        },
      },
      async (request, reply) => {
        const result = await useCases.getOrder(request.params.id);
        return result.ok ? toResponse(result.value) : sendProblem(reply, result.error);
      },
    );

    app.post(
      '/orders/:id/confirm',
      {
        schema: {
          tags: ['orders'],
          summary: 'Confirm a pending order',
          params: OrderParams,
          response: { 200: OrderResponse, 404: Problem, 409: Problem },
        },
      },
      async (request, reply) => {
        const result = await useCases.confirmOrder(request.params.id);
        return result.ok ? toResponse(result.value) : sendProblem(reply, result.error);
      },
    );

    app.post(
      '/orders/:id/cancel',
      {
        schema: {
          tags: ['orders'],
          summary: 'Cancel a pending or confirmed order',
          params: OrderParams,
          body: CancelOrderBody,
          response: { 200: OrderResponse, 404: Problem, 409: Problem },
        },
      },
      async (request, reply) => {
        const result = await useCases.cancelOrder(request.params.id, request.body?.reason ?? null);
        return result.ok ? toResponse(result.value) : sendProblem(reply, result.error);
      },
    );
  };
