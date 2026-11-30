import { loadEnv } from './config/env';
import { createContainer } from './container';
import { manageLifecycle } from './shutdown';

const env = loadEnv();
const container = await createContainer(env, 'worker');
await container.start();

container.logger.info('Worker started', {
  jobs: container.handlers.map(({ job }) => (job.cron ? `${job.name} (${job.cron})` : job.name)),
});

manageLifecycle({
  logger: container.logger,
  errorTracker: container.errorTracker,
  cleanup: () => container.stop(),
});
