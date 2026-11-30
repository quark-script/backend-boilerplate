import { createHmac, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { UnauthorizedError, ValidationError } from '../../core/errors';
import { type AppModule, defineEndpoint } from '../../core/http';
import { defineJob, handleJob, type JobQueue, type Logger } from '../../core/ports';
import type { DbContext } from '../../db/context';
import { webhookEvents } from './webhook.table';

const TOLERANCE_SECONDS = 300;

export const processWebhookJob = defineJob({
  name: 'webhooks.process',
  schema: z.object({ eventId: z.string() }),
  retry: { limit: 5, delaySeconds: 10, backoff: true },
});

const eventSchema = z.object({ id: z.string().min(1), type: z.string().min(1), data: z.unknown() });

/**
 * Verifies `x-signature: sha256=<hex>` = HMAC-SHA256(secret, `${x-timestamp}.${rawBody}`).
 * Timestamps older than 5 minutes are rejected to stop replays.
 */
export function verifySignature(input: {
  secret: string;
  rawBody: Buffer | undefined;
  signature: string | undefined;
  timestamp: string | undefined;
  now?: number;
}): boolean {
  const { secret, rawBody, signature, timestamp, now = Date.now() } = input;
  if (!rawBody || !signature || !timestamp) return false;
  const age = Math.abs(now / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > TOLERANCE_SECONDS) return false;
  const expected = `sha256=${createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex')}`;
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Webhook pattern: verify signature, store the event once (idempotency), acknowledge fast,
 * process in a retryable background job. Copy this per provider.
 */
export function webhooksModule(deps: {
  db: DbContext;
  jobs: JobQueue;
  logger: Logger;
  secret: string;
}): AppModule {
  const source = 'example';

  return {
    name: 'webhooks',
    endpoints: [
      defineEndpoint({
        method: 'post',
        path: '/webhooks/example',
        summary: 'Receive webhook events (example provider)',
        description: 'Signed with `x-signature` and `x-timestamp`. Body: `{ id, type, data }`.',
        rawBody: true,
        response: { schema: z.object({ received: z.literal(true), duplicate: z.boolean() }) },
        handler: async ({ body, rawBody, header }) => {
          const valid = verifySignature({
            secret: deps.secret,
            rawBody,
            signature: header('x-signature'),
            timestamp: header('x-timestamp'),
          });
          if (!valid) throw new UnauthorizedError('Invalid webhook signature');
          // Parse only after the signature check, so unsigned callers learn nothing.
          const parsed = eventSchema.safeParse(body);
          if (!parsed.success) throw new ValidationError(parsed.error.issues);
          const event = parsed.data;

          const [stored] = await deps.db.db
            .insert(webhookEvents)
            .values({ id: `${source}:${event.id}`, source, type: event.type, payload: event })
            .onConflictDoNothing()
            .returning({ id: webhookEvents.id });

          if (stored) await deps.jobs.add(processWebhookJob, { eventId: stored.id });
          return { received: true as const, duplicate: !stored };
        },
      }),
    ],
    jobs: [
      handleJob(processWebhookJob, async ({ eventId }) => {
        const [event] = await deps.db.db
          .select()
          .from(webhookEvents)
          .where(eq(webhookEvents.id, eventId));
        if (!event || event.processedAt) return;
        // Handle the event here (switch on event.type). Throwing makes the job retry.
        deps.logger.info('Webhook processed', { eventId, type: event.type });
        await deps.db.db
          .update(webhookEvents)
          .set({ processedAt: new Date() })
          .where(eq(webhookEvents.id, eventId));
      }),
    ],
  };
}
