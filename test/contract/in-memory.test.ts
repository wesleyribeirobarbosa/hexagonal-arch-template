import { InMemoryOrderRepository } from '../../src/adapters/out/persistence/in-memory-order-repository.js';
import { orderRepositoryContract } from './order-repository.contract.js';

orderRepositoryContract('in memory', async () => new InMemoryOrderRepository());
