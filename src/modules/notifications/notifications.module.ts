import { z } from 'zod';
import type { AppModule } from '../../core/http';
import { defineJob, type EmailMessage, type EmailSender, handleJob } from '../../core/ports';

/**
 * Retryable job: every email goes through the queue, so a provider outage only delays mail.
 * Enqueue with `jobs.add(sendEmailJob, message)`.
 */
export const sendEmailJob = defineJob({
  name: 'email.send',
  schema: z
    .object({ to: z.email(), template: z.string(), props: z.record(z.string(), z.unknown()) })
    .transform((message) => message as EmailMessage),
  retry: { limit: 5, delaySeconds: 30, backoff: true },
});

export function notificationsModule(deps: { email: EmailSender }): AppModule {
  return {
    name: 'notifications',
    jobs: [handleJob(sendEmailJob, (message) => deps.email.send(message))],
  };
}
