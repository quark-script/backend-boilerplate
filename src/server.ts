import { promisify } from 'node:util';
import { buildApp } from './app';
import { loadEnv } from './config/env';
import { manageLifecycle } from './shutdown';

const env = loadEnv();
const { app, container } = await buildApp(env);

const server = app.listen(env.PORT, () => {
  container.logger.info('API listening', {
    port: env.PORT,
    docs: env.DOCS_ENABLED ? '/docs' : 'off',
  });
});
// Keep-alive longer than typical load balancer idle timeouts (60s) to avoid 502s.
server.keepAliveTimeout = 65_000;

manageLifecycle({
  logger: container.logger,
  errorTracker: container.errorTracker,
  cleanup: async () => {
    await promisify(server.close.bind(server))();
    await container.stop();
  },
});
