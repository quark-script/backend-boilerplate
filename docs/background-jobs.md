# Background jobs

```ts
// contract: no logic, importable anywhere
export const sendEmailJob = defineJob({
  name: 'email.send',
  schema: z.object({ ... }),
  retry: { limit: 5, delaySeconds: 30, backoff: true },
});

await jobs.add(sendEmailJob, message);                 // enqueue (typed, validated)
handleJob(sendEmailJob, (data) => email.send(data));   // handler, registered in a module
```

- Retryable example: `email.send`. Scheduled example: `projects.archive-inactive` (`cron: '0 3 * * *'`, UTC).
- The API only enqueues. The worker process runs handlers, cron schedules and queue maintenance.
- pg-boss stores jobs in Postgres (schema `pgboss`), so there is no extra infrastructure. To move to SQS/EventBridge, implement `JobQueue` and `JobRunner` in a new adapter and switch it in `container.ts`.
