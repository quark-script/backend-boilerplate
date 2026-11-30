import type { z } from 'zod';

export interface RetryPolicy {
  /** Number of retries after the first failed attempt. */
  limit: number;
  /** Seconds between retries (base delay when backoff is on). */
  delaySeconds?: number;
  /** Exponential backoff with jitter. */
  backoff?: boolean;
}

/**
 * A job contract: name, payload schema and delivery policy. It holds no logic,
 * so any module can import it and enqueue the job without depending on its handler.
 */
export interface JobContract<TSchema extends z.ZodType = z.ZodType> {
  name: string;
  schema: TSchema;
  retry?: RetryPolicy;
  /** Cron expression (UTC). When set, the worker schedules the job automatically. */
  cron?: string;
}

export const defineJob = <TSchema extends z.ZodType>(contract: JobContract<TSchema>) => contract;

export interface JobHandler<TSchema extends z.ZodType = z.ZodType> {
  job: JobContract<TSchema>;
  handle(data: z.output<TSchema>, meta: { id: string }): Promise<void>;
}

export const handleJob = <TSchema extends z.ZodType>(
  job: JobContract<TSchema>,
  handle: JobHandler<TSchema>['handle'],
): JobHandler<TSchema> => ({ job, handle });

export interface EnqueueOptions {
  delaySeconds?: number;
  /** Only one job with this key can be queued at a time. */
  singletonKey?: string;
}

/** Port for background jobs. Swap pg-boss for SQS/EventBridge by writing another adapter. */
export interface JobQueue {
  add<TSchema extends z.ZodType>(
    job: JobContract<TSchema>,
    data: z.input<TSchema>,
    options?: EnqueueOptions,
  ): Promise<string | null>;
}

/** Runs registered handlers. Only the worker process needs it. */
export interface JobRunner {
  start(handlers: JobHandler[]): Promise<void>;
}
