import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { loadEnv } from '../config/env';
import { createDatabase } from './client';

/** In dev this resolves to src/db/migrations; in the build it is copied to dist/migrations. */
const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url));

export async function runMigrations(url: string): Promise<void> {
  const database = createDatabase({ url, poolMax: 1 });
  try {
    await migrate(database.db, { migrationsFolder });
  } finally {
    await database.close();
  }
}

if (import.meta.main) {
  const env = loadEnv();
  await runMigrations(env.DATABASE_URL);
  console.info('Migrations applied');
}
