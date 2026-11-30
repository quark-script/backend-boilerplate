import type { ErrorTracker, JobHandler, Logger } from '../../core/ports';

export interface QueuedJob {
  id: string;
  data: unknown;
  /** 0 on the first attempt, then 1, 2... on retries. */
  retryCount: number;
}

/**
 * Runs one job attempt with logging and error tracking, independent of the queue library.
 * Failures are rethrown so the queue retries them. Retries left: warning. Last attempt: error,
 * reported to the error tracker.
 */
export async function runJob(
  { job: contract, handle }: JobHandler,
  job: QueuedJob,
  deps: { logger: Logger; errorTracker: ErrorTracker },
): Promise<void> {
  const attempt = job.retryCount + 1;
  const log = deps.logger.child({ job: contract.name, jobId: job.id, attempt });
  const startedAt = performance.now();

  try {
    await handle(contract.schema.parse(job.data ?? {}), { id: job.id });
    log.info('Job completed', { durationMs: Math.round(performance.now() - startedAt) });
  } catch (error) {
    const retryLimit = contract.retry?.limit ?? 0;
    if (job.retryCount < retryLimit) {
      log.warn('Job failed, will retry', { err: error, retriesLeft: retryLimit - job.retryCount });
    } else {
      log.error('Job failed, no retries left', { err: error });
      deps.errorTracker.capture(error, { job: contract.name, jobId: job.id, attempts: attempt });
    }
    throw error;
  }
}
