import type { Env } from './config/env';
import { createContainer, type Overrides } from './container';

/**
 * Builds the HTTP app and its dependencies without listening.
 * server.ts listens on a port; a serverless handler (e.g. Lambda) can wrap the same app.
 */
export async function buildApp(env: Env, overrides?: Overrides) {
  const container = await createContainer(env, 'api', overrides);
  await container.start();
  return { app: container.createApp(), container };
}
