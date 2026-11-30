import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asUser, createTestApp, fakeAuth } from '../../../tests/helpers';
import type { FileStorage } from '../../core/ports';

/** The storage port is faked, so no S3 is needed. */
const fakeStorage: FileStorage = {
  createUploadUrl: async ({ key, contentType }) => ({
    key,
    url: `https://storage.test/${key}?signed=1`,
    method: 'PUT',
    headers: { 'content-type': contentType },
    expiresAt: new Date(Date.now() + 300_000),
  }),
  createDownloadUrl: async (key) => `https://storage.test/${key}?signed=1`,
};

describe('uploads API', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  beforeAll(async () => {
    ctx = await createTestApp({ authService: fakeAuth, storage: fakeStorage });
  });
  afterAll(() => ctx?.container.stop());

  it('creates a pre-signed upload under the user prefix', async () => {
    const res = await request(ctx.app)
      .post('/api/v1/uploads')
      .set(asUser('alice'))
      .send({ filename: 'my report.pdf', contentType: 'application/pdf', size: 1024 })
      .expect(201);
    expect(res.body.data.key).toMatch(/^uploads\/alice\/[\w-]+-my_report\.pdf$/);
    expect(res.body.data.method).toBe('PUT');
  });

  it('rejects disallowed types and oversized files', async () => {
    await request(ctx.app)
      .post('/api/v1/uploads')
      .set(asUser('alice'))
      .send({ filename: 'x.exe', contentType: 'application/x-msdownload', size: 10 })
      .expect(422);
    await request(ctx.app)
      .post('/api/v1/uploads')
      .set(asUser('alice'))
      .send({ filename: 'big.pdf', contentType: 'application/pdf', size: 50 * 1024 * 1024 })
      .expect(422);
  });

  it("does not hand out download URLs for other users' files", async () => {
    await request(ctx.app)
      .get('/api/v1/uploads/download-url?key=uploads/bob/file.pdf')
      .set(asUser('alice'))
      .expect(404);
    await request(ctx.app)
      .get('/api/v1/uploads/download-url?key=uploads/alice/file.pdf')
      .set(asUser('alice'))
      .expect(200);
  });

  it('is documented in OpenAPI', async () => {
    const res = await request(ctx.app).get('/docs/openapi.json').expect(200);
    expect(res.body.paths['/api/v1/uploads'].post).toBeDefined();
  });
});
