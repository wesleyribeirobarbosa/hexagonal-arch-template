import Fastify, { type FastifyServerOptions } from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { OrderUseCases } from '../../../application/ports/in.js';
import type { HealthIndicator } from '../../../application/ports/out.js';
import { healthRoutes } from './routes/health.js';
import { orderRoutes } from './routes/orders.js';

export interface HttpDependencies {
  readonly useCases: OrderUseCases;
  readonly health: readonly HealthIndicator[];
}

export async function buildServer(deps: HttpDependencies, options: FastifyServerOptions = {}) {
  const app = Fastify({ requestIdHeader: 'x-request-id', ...options }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setErrorHandler((error, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply
        .code(400)
        .type('application/problem+json')
        .send({
          type: 'request.invalid',
          title: 'Invalid request',
          status: 400,
          errors: error.validation.map((v) => ({ path: v.instancePath || '/', message: v.message })),
        });
    }
    // Fastify's own 4xx errors (bad JSON, body too large...) keep their status; anything else is a 500.
    const { statusCode, message } = error as { statusCode?: number; message?: string };
    const status = typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500 ? statusCode : 500;
    if (status === 500) request.log.error({ err: error }, 'unhandled error');
    return reply
      .code(status)
      .type('application/problem+json')
      .send({
        type: status === 500 ? 'server.error' : 'request.error',
        title: status === 500 ? 'Internal error' : (message ?? 'Bad request'),
        status,
      });
  });

  await app.register(swagger, {
    openapi: { info: { title: 'Orders service', description: 'Hexagonal architecture template', version: '2.0.0' } },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  await app.register(healthRoutes(deps.health));
  await app.register(orderRoutes(deps.useCases));
  return app;
}
