import { type Logger as PinoLogger, pino } from 'pino';
import { requestContext } from '../../core/context';
import type { Logger } from '../../core/ports';

export function createPino(options: { level: string; name: string }): PinoLogger {
  return pino({
    name: options.name,
    level: options.level,
    // Every log line written inside a request carries its request id.
    mixin: () => {
      const ctx = requestContext.get();
      return ctx ? { requestId: ctx.requestId, userId: ctx.userId } : {};
    },
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'res.headers["set-cookie"]',
        '*.password',
      ],
      censor: '[redacted]',
    },
  });
}

/** Adapts pino to the Logger port. */
export function toLogger(instance: PinoLogger): Logger {
  return {
    debug: (message, context) => instance.debug(context ?? {}, message),
    info: (message, context) => instance.info(context ?? {}, message),
    warn: (message, context) => instance.warn(context ?? {}, message),
    error: (message, context) => instance.error(context ?? {}, message),
    child: (bindings) => toLogger(instance.child(bindings)),
  };
}
