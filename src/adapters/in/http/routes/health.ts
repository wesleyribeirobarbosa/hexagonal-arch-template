import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { HealthIndicator } from '../../../../application/ports/out.js';

const Health = z.object({
  status: z.enum(['ok', 'unavailable']),
  checks: z.record(z.string(), z.boolean()).optional(),
});

/** Liveness: the process answers. Readiness: its dependencies answer too (use it for load balancers). */
export const healthRoutes =
  (indicators: readonly HealthIndicator[]): FastifyPluginAsyncZod =>
  async (app) => {
    app.get('/health/live', { schema: { tags: ['health'], response: { 200: Health } } }, async () => ({
      status: 'ok' as const,
    }));

    app.get(
      '/health/ready',
      { schema: { tags: ['health'], response: { 200: Health, 503: Health } } },
      async (_request, reply) => {
        const results = await Promise.all(indicators.map(async (i) => [i.name, await i.check()] as const));
        const checks = Object.fromEntries(results);
        const healthy = results.every(([, up]) => up);
        return reply.code(healthy ? 200 : 503).send({ status: healthy ? 'ok' : 'unavailable', checks });
      },
    );
  };
