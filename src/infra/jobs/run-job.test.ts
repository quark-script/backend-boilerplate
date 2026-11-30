import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { defineJob, type ErrorTracker, handleJob, type Logger } from '../../core/ports';
import { runJob } from './run-job';

function setup(handle: () => Promise<void>) {
  const calls: { level: string; message: string }[] = [];
  const logger: Logger = {
    debug: (message) => calls.push({ level: 'debug', message }),
    info: (message) => calls.push({ level: 'info', message }),
    warn: (message) => calls.push({ level: 'warn', message }),
    error: (message) => calls.push({ level: 'error', message }),
    child: () => logger,
  };
  const errorTracker: ErrorTracker = { capture: vi.fn(), flush: async () => {} };
  const job = defineJob({ name: 'test.job', schema: z.object({}), retry: { limit: 2 } });
  const handler = handleJob(job, handle);
  const run = (retryCount: number) =>
    runJob(handler, { id: 'job-1', data: {}, retryCount }, { logger, errorTracker });
  return { run, calls, errorTracker };
}

describe('runJob', () => {
  it('logs success', async () => {
    const { run, calls, errorTracker } = setup(async () => {});
    await run(0);
    expect(calls).toEqual([{ level: 'info', message: 'Job completed' }]);
    expect(errorTracker.capture).not.toHaveBeenCalled();
  });

  it('warns and rethrows while retries are left, without reporting', async () => {
    const { run, calls, errorTracker } = setup(async () => {
      throw new Error('SES down');
    });
    await expect(run(1)).rejects.toThrow('SES down');
    expect(calls).toEqual([{ level: 'warn', message: 'Job failed, will retry' }]);
    expect(errorTracker.capture).not.toHaveBeenCalled();
  });

  it('reports to the error tracker on the last attempt', async () => {
    const error = new Error('SES down');
    const { run, calls, errorTracker } = setup(async () => {
      throw error;
    });
    await expect(run(2)).rejects.toBe(error);
    expect(calls).toEqual([{ level: 'error', message: 'Job failed, no retries left' }]);
    expect(errorTracker.capture).toHaveBeenCalledWith(error, {
      job: 'test.job',
      jobId: 'job-1',
      attempts: 3,
    });
  });
});
