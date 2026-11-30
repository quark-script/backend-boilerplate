import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

export type Database = NodePgDatabase;

export interface DatabaseOptions {
  url: string;
  poolMax?: number;
  ssl?: boolean;
}

/**
 * One pool per process. On a VM/container use a normal pool size; behind RDS Proxy or
 * PgBouncer (serverless) keep `poolMax` small and let the proxy do the pooling.
 */
export function createDatabase({ url, poolMax = 10, ssl = false }: DatabaseOptions) {
  const pool = new Pool({
    connectionString: url,
    max: poolMax,
    ssl: ssl ? { rejectUnauthorized: true } : undefined,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  const db = drizzle({ client: pool, casing: 'snake_case' });

  return {
    db,
    ping: async () => {
      await pool.query('select 1');
    },
    close: () => pool.end(),
  };
}
