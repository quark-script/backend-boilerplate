import { sql } from 'drizzle-orm';
import { buildApp } from '../src/app';
import { loadEnv } from '../src/config/env';
import type { Overrides } from '../src/container';
import type { AuthService, Role } from '../src/core/auth';
import { createInMemoryJobs } from '../src/infra/jobs/in-memory';

/**
 * Fake auth for module tests: the user comes from `x-test-user` (`<id>:<role>`).
 * The real Better Auth flow is covered in tests/auth.test.ts.
 */
export const fakeAuth: AuthService = {
  async getSession(headers) {
    const value = headers.get('x-test-user');
    if (!value) return null;
    const [id = '', role = 'user'] = value.split(':');
    return {
      id: `session-${id}`,
      expiresAt: new Date(Date.now() + 60_000),
      user: { id, role: role as Role, email: `${id}@example.com`, name: id, emailVerified: true },
    };
  },
};

export const asUser = (id: string, role: Role = 'user') => ({ 'x-test-user': `${id}:${role}` });

/** Real app with in-memory jobs (recorded, not run). */
export async function createTestApp(
  overrides: Overrides = {},
  envOverrides: Record<string, string> = {},
) {
  const env = loadEnv({ ...process.env, ...envOverrides });
  const jobs = createInMemoryJobs();
  const { app, container } = await buildApp(env, { jobs: jobs.queue, ...overrides });
  return { app, container, jobs };
}

export async function truncateAll(
  container: Awaited<ReturnType<typeof createTestApp>>['container'],
) {
  await container.db.db.execute(
    sql`truncate table audit_logs, projects, webhook_events, rate_limits, verifications, accounts, sessions, users cascade`,
  );
}
