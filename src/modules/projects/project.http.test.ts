import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { asUser, createTestApp, fakeAuth, truncateAll } from '../../../tests/helpers';

/** Integration tests: real HTTP stack and Postgres, fake auth. */
describe('projects API', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  beforeAll(async () => {
    ctx = await createTestApp({ authService: fakeAuth });
  });
  beforeEach(() => truncateAll(ctx.container));
  afterAll(() => ctx?.container.stop());

  const create = (name: string, owner = 'alice') =>
    request(ctx.app).post('/api/v1/projects').set(asUser(owner)).send({ name });

  it('requires authentication', async () => {
    await request(ctx.app).get('/api/v1/projects').expect(401);
  });

  it('creates and fetches a project', async () => {
    const created = await create('  Apollo  ').expect(201);
    expect(created.body.data).toMatchObject({ name: 'Apollo', status: 'active', ownerId: 'alice' });
    expect(created.body.data.deletedAt).toBeUndefined();

    const fetched = await request(ctx.app)
      .get(`/api/v1/projects/${created.body.data.id}`)
      .set(asUser('alice'))
      .expect(200);
    expect(fetched.body.data.createdAt).toBe(created.body.data.createdAt);
  });

  it('validates input and lists every problem', async () => {
    const res = await request(ctx.app)
      .post('/api/v1/projects')
      .set(asUser('alice'))
      .send({ name: '', description: 1 })
      .expect(422);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
    expect(res.body.errors.map((error: { path: string }) => error.path)).toEqual(
      expect.arrayContaining(['body.name', 'body.description']),
    );
    await request(ctx.app).get('/api/v1/projects/not-a-uuid').set(asUser('alice')).expect(422);
  });

  it('paginates, filters and scopes by owner', async () => {
    for (const name of ['Alpha', 'Beta', 'Gamma']) await create(name).expect(201);
    await create('Other', 'bob').expect(201);

    const page = await request(ctx.app)
      .get('/api/v1/projects?page=2&pageSize=2')
      .set(asUser('alice'))
      .expect(200);
    expect(page.body.meta).toEqual({ page: 2, pageSize: 2, total: 3, totalPages: 2 });
    expect(page.body.data).toHaveLength(1);

    const search = await request(ctx.app)
      .get('/api/v1/projects?search=amm')
      .set(asUser('alice'))
      .expect(200);
    expect(search.body.data.map((p: { name: string }) => p.name)).toEqual(['Gamma']);
  });

  it('updates a project', async () => {
    const { body } = await create('Apollo').expect(201);
    const res = await request(ctx.app)
      .patch(`/api/v1/projects/${body.data.id}`)
      .set(asUser('alice'))
      .send({ status: 'archived' })
      .expect(200);
    expect(res.body.data.status).toBe('archived');
    await request(ctx.app)
      .patch(`/api/v1/projects/${body.data.id}`)
      .set(asUser('bob'))
      .send({ name: 'x' })
      .expect(404);
  });

  it('only lets admins delete (permission guard), and deletes softly', async () => {
    const { body } = await create('Apollo').expect(201);
    const url = `/api/v1/projects/${body.data.id}`;
    await request(ctx.app).delete(url).set(asUser('alice')).expect(403);
    await request(ctx.app).delete(url).set(asUser('root', 'admin')).expect(204);
    await request(ctx.app).get(url).set(asUser('root', 'admin')).expect(404);
  });

  it('records who created, updated and deleted a project in the audit log', async () => {
    const { body } = await create('Apollo').expect(201);
    const id = body.data.id;
    await request(ctx.app)
      .patch(`/api/v1/projects/${id}`)
      .set(asUser('alice'))
      .send({ name: 'Apollo 2' })
      .expect(200);
    await request(ctx.app)
      .delete(`/api/v1/projects/${id}`)
      .set(asUser('root', 'admin'))
      .expect(204);

    // Only superadmin can read it.
    await request(ctx.app).get('/api/v1/audit-logs').set(asUser('root', 'admin')).expect(403);
    const res = await request(ctx.app)
      .get(`/api/v1/audit-logs?resourceType=project&resourceId=${id}`)
      .set(asUser('boss', 'superadmin'))
      .expect(200);

    expect(
      res.body.data.map((entry: { action: string; actorId: string; actorRole: string }) => [
        entry.action,
        entry.actorId,
        entry.actorRole,
      ]),
    ).toEqual([
      ['project.deleted', 'root', 'admin'],
      ['project.updated', 'alice', 'user'],
      ['project.created', 'alice', 'user'],
    ]);
    expect(res.body.data[1].metadata).toEqual({ fields: ['name'] });
    expect(res.body.data[0].requestId).toBeTruthy();
    expect(res.body.data[0].ip).toBeTruthy();
  });
});
