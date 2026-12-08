import { pino } from 'pino';
import { buildServer } from './adapters/in/http/server.js';
import { loadEnv } from './config/env.js';
import { buildContainer } from './container.js';

const env = loadEnv();
const logger = pino({
  level: env.LOG_LEVEL,
  ...(env.NODE_ENV === 'development' && {
    transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss' } },
  }),
});

const container = await buildContainer(env, logger);
const app = await buildServer(container, { loggerInstance: logger });

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  logger.info({ signal }, 'shutting down');
  const force = setTimeout(() => process.exit(1), 10_000).unref();
  try {
    await app.close(); // stops accepting connections, waits for in-flight requests
    await container.close();
    clearTimeout(force);
    process.exit(0);
  } catch (error) {
    logger.error({ err: error }, 'error during shutdown');
    process.exit(1);
  }
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

try {
  await app.listen({ host: env.HOST, port: env.PORT });
  logger.info(`docs at http://localhost:${env.PORT}/docs`);
} catch (error) {
  logger.fatal({ err: error }, 'could not start');
  await container.close();
  process.exit(1);
}
