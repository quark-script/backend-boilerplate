import type { ErrorTracker, Logger } from '../../core/ports';

/** The slice of the Sentry SDK this adapter uses. */
interface SentrySdk {
  init(options: { dsn: string; environment: string; tracesSampleRate: number }): void;
  captureException(error: unknown, hint?: { extra?: Record<string, unknown> }): void;
  flush(timeoutMs?: number): Promise<boolean>;
}

/**
 * Sentry when SENTRY_DSN is set, otherwise a no-op. The SDK is an opt-in install
 * (`pnpm add @sentry/node`) so it adds nothing to the image when unused.
 * Swap vendors by implementing ErrorTracker.
 */
export async function createErrorTracker(options: {
  dsn?: string;
  environment: string;
  logger: Logger;
}): Promise<ErrorTracker> {
  const noop: ErrorTracker = { capture: () => {}, flush: async () => {} };
  if (!options.dsn) return noop;

  const sdkName = '@sentry/node';
  const Sentry = (await import(sdkName).catch(() => null)) as SentrySdk | null;
  if (!Sentry) {
    options.logger.warn(
      'SENTRY_DSN is set but @sentry/node is not installed: run `pnpm add @sentry/node`',
    );
    return noop;
  }
  Sentry.init({ dsn: options.dsn, environment: options.environment, tracesSampleRate: 0 });
  options.logger.info('Error tracking enabled (Sentry)');
  return {
    capture: (error, context) => Sentry.captureException(error, { extra: context }),
    flush: async () => {
      await Sentry.flush(2000);
    },
  };
}
