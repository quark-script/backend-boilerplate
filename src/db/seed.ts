import { eq } from 'drizzle-orm';
import { loadEnv } from '../config/env';
import { createContainer } from '../container';
import { users } from '../infra/auth/auth.table';
import { createInMemoryJobs } from '../infra/jobs/in-memory';
import { projects } from '../modules/projects/project.table';

/**
 * Idempotent development seed: a superadmin user and a few projects.
 * Credentials: SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD (defaults below, dev only).
 */
const env = loadEnv();
if (env.isProduction) throw new Error('Refusing to seed a production database');

const container = await createContainer(env, 'api', { jobs: createInMemoryJobs().queue });
const { db } = container.db;
const email = process.env.SEED_ADMIN_EMAIL ?? 'superadmin@example.com';
const password = process.env.SEED_ADMIN_PASSWORD ?? 'admin-password-123';

try {
  let [admin] = await db.select().from(users).where(eq(users.email, email));
  if (!admin && container.auth) {
    await container.auth.api.signUpEmail({ body: { email, password, name: 'Superadmin' } });
    [admin] = await db
      .update(users)
      .set({ role: 'superadmin', emailVerified: true })
      .where(eq(users.email, email))
      .returning();
    container.logger.info('Seeded superadmin user', { email });
  }

  const ownerId = admin?.id ?? 'seed-user';
  const existing = await db.$count(projects);
  if (existing === 0) {
    await db.insert(projects).values(
      ['Apollo', 'Gemini', 'Mercury'].map((name) => ({
        name,
        ownerId,
        description: `${name} sample project`,
      })),
    );
    container.logger.info('Seeded projects');
  }
} finally {
  await container.stop();
}
