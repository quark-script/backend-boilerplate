import type { ErrorTracker, Logger } from './core/ports';

interface LifecycleOptions {
  logger: Logger;
  errorTracker: ErrorTracker;
  /** Releases resources (server, queue, database). Runs once. */
  cleanup: () => Promise<void>;
  timeoutMs?: number;
}

/**
 * Process lifecycle for the API and the worker:
 * - SIGTERM/SIGINT: graceful shutdown, with a hard timeout so the process never hangs.
 * - Uncaught exception: logged, reported, then exit(1). The process state is unknown, so the
 *   orchestrator (Docker, systemd) restarts it.
 * - Unhandled promise rejection: logged and reported; the process keeps running.
 */
export function manageLifecycle({
  logger,
  errorTracker,
  cleanup,
  timeoutMs = 25_000,
}: LifecycleOptions) {
  let stopping = false;

  const stop = async (reason: string, exitCode: number) => {
    if (stopping) return;
    stopping = true;
    logger.info('Shutting down', { reason });
    setTimeout(() => {
      logger.error('Shutdown timed out, forcing exit');
      process.exit(1);
    }, timeoutMs).unref();
    try {
      await cleanup();
    } catch (error) {
      logger.error('Shutdown failed', { err: error });
      exitCode = 1;
    }
    process.exit(exitCode);
  };

  process.on('SIGTERM', () => stop('SIGTERM', 0));
  process.on('SIGINT', () => stop('SIGINT', 0));

  process.on('uncaughtException', async (error) => {
    logger.error('Uncaught exception', { err: error });
    errorTracker.capture(error, { source: 'uncaughtException' });
    await errorTracker.flush().catch(() => {});
    await stop('uncaughtException', 1);
  });

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { err: reason });
    errorTracker.capture(reason, { source: 'unhandledRejection' });
  });
}
