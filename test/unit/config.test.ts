import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/config/env.js';
import { systemClock, uuidGenerator } from '../../src/adapters/out/system/system.js';

describe('loadEnv', () => {
  it('applies safe defaults', () => {
    expect(loadEnv({})).toEqual({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: 3000,
      LOG_LEVEL: 'info',
      PERSISTENCE: 'memory',
      MONGO_DB: 'orders',
    });
  });

  it('coerces numbers and accepts mongo settings', () => {
    const env = loadEnv({ PORT: '8080', PERSISTENCE: 'mongo', MONGO_URL: 'mongodb://db:27017' });
    expect(env).toMatchObject({ PORT: 8080, PERSISTENCE: 'mongo', MONGO_URL: 'mongodb://db:27017' });
  });

  it('fails fast with a message that names the setting', () => {
    expect(() => loadEnv({ PORT: 'abc' })).toThrow(/Invalid environment:\n {2}PORT:/);
    expect(() => loadEnv({ PERSISTENCE: 'mongo' })).toThrow(/MONGO_URL: MONGO_URL is required when PERSISTENCE=mongo/);
  });
});

describe('system adapters', () => {
  it('gives the current time and unique ids', () => {
    expect(Math.abs(systemClock.now().getTime() - Date.now())).toBeLessThan(1000);
    expect(uuidGenerator.next()).toMatch(/^[0-9a-f-]{36}$/);
    expect(uuidGenerator.next()).not.toBe(uuidGenerator.next());
  });
});
