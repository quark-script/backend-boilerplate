import { AsyncLocalStorage } from 'node:async_hooks';
import type { UnitOfWork } from '../core/ports';
import type { Database } from './client';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
export type Executor = Database | Transaction;

/**
 * Gives repositories the current executor: the active transaction if one is running,
 * otherwise the pool. Services start transactions with `run()` without knowing about Drizzle.
 */
export interface DbContext extends UnitOfWork {
  readonly db: Executor;
}

export function createDbContext(database: Database): DbContext {
  const storage = new AsyncLocalStorage<Transaction>();
  return {
    get db() {
      return storage.getStore() ?? database;
    },
    run(fn) {
      if (storage.getStore()) return fn();
      return database.transaction((tx) => storage.run(tx, fn));
    },
  };
}
