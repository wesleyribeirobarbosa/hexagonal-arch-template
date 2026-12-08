import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    PERSISTENCE: z.enum(['memory', 'mongo']).default('memory'),
    MONGO_URL: z.string().min(1).optional(),
    MONGO_DB: z.string().min(1).default('orders'),
  })
  .refine((env) => env.PERSISTENCE !== 'mongo' || env.MONGO_URL, {
    message: 'MONGO_URL is required when PERSISTENCE=mongo',
    path: ['MONGO_URL'],
  });

export type Env = z.infer<typeof schema>;

/** Reads and validates the environment once, at startup. A bad config fails fast with a clear message. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment:\n${problems}`);
  }
  return parsed.data;
}
