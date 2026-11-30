import { PgBoss } from 'pg-boss';
import type {
  ErrorTracker,
  JobContract,
  JobHandler,
  JobQueue,
  JobRunner,
  Logger,
} from '../../core/ports';
import { runJob } from './run-job';

interface PgBossOptions {
  connectionString: string;
  logger: Logger;
  errorTracker: ErrorTracker;
  /** Worker mode runs maintenance and cron scheduling. The API process only enqueues. */
  role: 'api' | 'worker';
}

/** pg-boss adapter: jobs live in Postgres (schema `pgboss`), so no extra infrastructure. */
export function createPgBossJobs({ connectionString, logger, errorTracker, role }: PgBossOptions) {
  const isWorker = role === 'worker';
  const boss = new PgBoss({
    connectionString,
    schema: 'pgboss',
    supervise: isWorker,
    schedule: isWorker,
  });
  boss.on('error', (error) => {
    logger.error('Job queue error', { err: error });
    errorTracker.capture(error, { source: 'pg-boss' });
  });

  /** Creates a queue per job contract and syncs its retry policy, so contract changes apply on deploy. */
  const start = async (contracts: JobContract[]) => {
    await boss.start();
    for (const { name, retry } of contracts) {
      const policy = {
        retryLimit: retry?.limit ?? 0,
        retryDelay: retry?.delaySeconds ?? 0,
        retryBackoff: retry?.backoff ?? false,
      };
      await boss.createQueue(name, policy);
      await boss.updateQueue(name, policy);
    }
  };

  const queue: JobQueue = {
    async add(job, data, options) {
      const payload = job.schema.parse(data) as object;
      return boss.send(job.name, payload, {
        startAfter: options?.delaySeconds,
        singletonKey: options?.singletonKey,
      });
    },
  };

  const runner: JobRunner = {
    async start(handlers: JobHandler[]) {
      for (const handler of handlers) {
        await boss.work(handler.job.name, async ([item]) => {
          if (item) await runJob(handler, item, { logger, errorTracker });
        });
        if (handler.job.cron) await boss.schedule(handler.job.name, handler.job.cron);
      }
    },
  };

  return { queue, runner, start, stop: () => boss.stop({ graceful: true, timeout: 20_000 }) };
}
