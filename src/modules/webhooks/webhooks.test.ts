import { createHmac } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, truncateAll } from '../../../tests/helpers';
import { verifySignature } from './webhooks.module';

const secret = 'whsec_test_secret_value';

const sign = (body: string, timestamp = Math.floor(Date.now() / 1000)) => ({
  'x-timestamp': String(timestamp),
  'x-signature': `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`,
  'content-type': 'application/json',
});

describe('webhooks', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  beforeAll(async () => {
    ctx = await createTestApp({}, { WEBHOOKS_ENABLED: 'true', WEBHOOK_SECRET: secret });
    await truncateAll(ctx.container);
  });
  afterAll(() => ctx?.container.stop());

  it('rejects bad and stale signatures', () => {
    const rawBody = Buffer.from('{}');
    const headers = sign('{}');
    expect(
      verifySignature({
        secret,
        rawBody,
        signature: headers['x-signature'],
        timestamp: headers['x-timestamp'],
      }),
    ).toBe(true);
    expect(
      verifySignature({
        secret: 'wrong-secret-value',
        rawBody,
        signature: headers['x-signature'],
        timestamp: headers['x-timestamp'],
      }),
    ).toBe(false);
    const old = sign('{}', Math.floor(Date.now() / 1000) - 3600);
    expect(
      verifySignature({
        secret,
        rawBody,
        signature: old['x-signature'],
        timestamp: old['x-timestamp'],
      }),
    ).toBe(false);
  });

  it('accepts an event once and queues processing (idempotent)', async () => {
    const body = JSON.stringify({ id: 'evt_1', type: 'invoice.paid', data: { amount: 10 } });
    const send = () => request(ctx.app).post('/api/v1/webhooks/example').set(sign(body)).send(body);

    expect((await send().expect(200)).body).toEqual({ received: true, duplicate: false });
    expect((await send().expect(200)).body).toEqual({ received: true, duplicate: true });
    expect(ctx.jobs.jobs.filter((job) => job.name === 'webhooks.process')).toHaveLength(1);

    await request(ctx.app)
      .post('/api/v1/webhooks/example')
      .set({ ...sign(body), 'x-signature': 'sha256=00' })
      .send(body)
      .expect(401);
  });
});
