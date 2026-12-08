import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoOrderRepository } from '../../src/adapters/out/persistence/mongo/mongo-order-repository.js';
import { orderRepositoryContract } from './order-repository.contract.js';

// A real mongod, started in-process: no Docker needed to run the suite.
let server: MongoMemoryServer;
let client: MongoClient;
let n = 0;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  client = await new MongoClient(server.getUri()).connect();
});

afterAll(async () => {
  await client?.close();
  await server?.stop();
});

orderRepositoryContract('mongodb', async () => {
  const repo = new MongoOrderRepository(client.db(`test-${++n}`));
  await repo.ensureIndexes();
  return repo;
});

describe('MongoOrderRepository health', () => {
  it('answers ping while connected', async () => {
    expect(await new MongoOrderRepository(client.db('health')).check()).toBe(true);
  });
});
