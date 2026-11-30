import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '../src/core/auth';
import { users } from '../src/infra/auth/auth.table';
import { auditLogs } from '../src/modules/audit/audit.table';
import { createTestApp, truncateAll } from './helpers';

const origin = 'http://localhost:5173';

describe('auth (Better Auth, real flow)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await truncateAll(ctx.container);
    ctx.jobs.clear();
  });
  afterAll(() => ctx?.container.stop());

  it('signs up, verifies email, signs in and reads /me', async () => {
    const credentials = { email: 'ada@example.com', password: 'correct-horse-battery' };

    await request(ctx.app)
      .post('/api/auth/sign-up/email')
      .set('origin', origin)
      .send({ ...credentials, name: 'Ada' })
      .expect(200);

    // Unverified users cannot sign in.
    await request(ctx.app)
      .post('/api/auth/sign-in/email')
      .set('origin', origin)
      .send(credentials)
      .expect(403);

    // The verification email was queued as a job, not sent inline.
    const job = ctx.jobs.jobs.find((item) => item.name === 'email.send');
    const message = job?.data as { template: string; props: { url: string } };
    expect(message.template).toBe('verify-email');
    const verifyUrl = new URL(message.props.url);
    await request(ctx.app)
      .get(verifyUrl.pathname + verifyUrl.search)
      .expect((res) => {
        expect([200, 302]).toContain(res.status);
      });

    const signIn = await request(ctx.app)
      .post('/api/auth/sign-in/email')
      .set('origin', origin)
      .send(credentials)
      .expect(200);
    const setCookie = signIn.headers['set-cookie'] as unknown as string[];
    const cookie = setCookie.map((value) => value.split(';')[0]).join('; ');

    const me = await request(ctx.app).get('/api/v1/me').set('cookie', cookie).expect(200);
    expect(me.body.data).toMatchObject({
      email: credentials.email,
      role: 'user',
      emailVerified: true,
    });
  });

  /** Creates a verified user with a role and returns its session cookie. */
  async function signInAs(role: Role) {
    const credentials = { email: `${role}@example.com`, password: 'correct-horse-battery' };
    await request(ctx.app)
      .post('/api/auth/sign-up/email')
      .set('origin', origin)
      .send({ ...credentials, name: role })
      .expect(200);
    await ctx.container.db.db
      .update(users)
      .set({ role, emailVerified: true })
      .where(eq(users.email, credentials.email));
    const res = await request(ctx.app)
      .post('/api/auth/sign-in/email')
      .set('origin', origin)
      .send(credentials)
      .expect(200);
    return (res.headers['set-cookie'] as unknown as string[])
      .map((value) => value.split(';')[0])
      .join('; ');
  }

  it('lets only superadmins manage users', async () => {
    const listUsers = (cookie: string) =>
      request(ctx.app)
        .get('/api/auth/admin/list-users')
        .set('origin', origin)
        .set('cookie', cookie);

    expect((await listUsers(await signInAs('user'))).status).toBe(403);
    expect((await listUsers(await signInAs('admin'))).status).toBe(403);
    const res = await listUsers(await signInAs('superadmin'));
    expect(res.status).toBe(200);
    expect(res.body.users).toHaveLength(3);
  });

  it('audits sign-ins (including failures) and admin role changes', async () => {
    await request(ctx.app)
      .post('/api/auth/sign-in/email')
      .set('origin', origin)
      .send({ email: 'nobody@example.com', password: 'wrong-password-1' })
      .expect(401);

    const superadmin = await signInAs('superadmin');
    const target = await ctx.container.db.db
      .select()
      .from(users)
      .where(eq(users.email, 'superadmin@example.com'));
    await request(ctx.app)
      .post('/api/auth/admin/set-role')
      .set('origin', origin)
      .set('cookie', superadmin)
      .send({ userId: target[0]?.id, role: 'admin' })
      .expect(200);

    const rows = await ctx.container.db.db.select().from(auditLogs).orderBy(auditLogs.createdAt);
    const summary = rows.map((row) => [row.action, row.actorRole, row.metadata]);
    expect(summary).toEqual(
      expect.arrayContaining([
        ['auth.sign-in-failed', null, { email: 'nobody@example.com' }],
        ['auth.sign-up', 'user', {}],
        ['auth.sign-in', 'superadmin', {}],
        ['admin.role-changed', 'superadmin', { userId: target[0]?.id, role: 'admin' }],
      ]),
    );
    // Passwords never reach the audit log.
    expect(JSON.stringify(rows)).not.toContain('correct-horse-battery');
  });

  it('exposes only allowlisted auth routes', async () => {
    await request(ctx.app)
      .post('/api/auth/sign-in/social')
      .set('origin', origin)
      .send({})
      .expect(404);
    await request(ctx.app).get('/api/auth/list-accounts').expect(404);
    await request(ctx.app).post('/api/auth/delete-user').set('origin', origin).send({}).expect(404);
    await request(ctx.app).get('/api/auth/open-api/generate-schema').expect(404);
    await request(ctx.app).get('/api/auth/ok').expect(200);

    const docs = await request(ctx.app).get('/docs/openapi.json').expect(200);
    const authPaths = Object.keys(docs.body.paths).filter((path) => path.startsWith('/api/auth'));
    expect(authPaths).toContain('/api/auth/reset-password/{token}');
    expect(authPaths).not.toContain('/api/auth/sign-in/social');
    expect(authPaths).not.toContain('/api/auth/delete-user');
  });

  it('requires a session for /me', async () => {
    const res = await request(ctx.app).get('/api/v1/me').expect(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('blocks cross-site state changes that carry cookies (CSRF)', async () => {
    const res = await request(ctx.app)
      .post('/api/v1/projects')
      .set('cookie', 'better-auth.session_token=x')
      .set('origin', 'https://evil.example')
      .send({ name: 'x' });
    expect(res.status).toBe(403);
  });
});
