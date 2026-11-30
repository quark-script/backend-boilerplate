import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { Logger as PinoLogger } from 'pino';
import { pinoHttp } from 'pino-http';
import { requestContext } from '../../core/context';
import { ForbiddenError } from '../../core/errors';

const REQUEST_ID = /^[\w-]{1,128}$/;

/** Assigns a request id (or reuses a valid incoming x-request-id), logs the request, sets context. */
export function requestTracking(logger: PinoLogger): RequestHandler[] {
  return [
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id =
          typeof incoming === 'string' && REQUEST_ID.test(incoming) ? incoming : randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      customLogLevel: (_req, res, error) =>
        error || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/ready' },
    }),
    (req, _res, next) => requestContext.run({ requestId: String(req.id), ip: req.ip }, next),
  ];
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF protection for cookie based auth, without tokens: browsers send Origin and
 * Sec-Fetch-Site on cross-site requests, so unsafe requests that carry cookies must come
 * from the same site or a trusted origin. Requests without cookies (API clients) pass.
 */
export function originCheck(trustedOrigins: string[]): RequestHandler {
  const trusted = new Set(trustedOrigins);
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method) || !req.headers.cookie) return next();
    const site = req.headers['sec-fetch-site'];
    const origin = req.headers.origin;
    if (site === 'same-origin' || site === 'none') return next();
    if (origin && trusted.has(origin)) return next();
    if (!origin && !site) return next();
    next(new ForbiddenError('Cross-site request blocked'));
  };
}
