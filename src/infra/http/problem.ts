import type { ErrorRequestHandler, RequestHandler } from 'express';
import { z } from 'zod';
import { requestContext } from '../../core/context';
import { AppError, NotFoundError } from '../../core/errors';
import type { ErrorTracker, Logger } from '../../core/ports';

/** RFC 9457 problem details. Every error response has this shape. */
export const problemSchema = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.number().int(),
    detail: z.string(),
    code: z.string(),
    requestId: z.string().optional(),
    errors: z.unknown().optional(),
  })
  .meta({ id: 'Problem' });

type Problem = z.infer<typeof problemSchema>;

const STATUS_TITLES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  413: 'Payload Too Large',
  422: 'Unprocessable Content',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

function toProblem(error: unknown): Problem {
  const base = (status: number, code: string, detail: string, errors?: unknown): Problem => ({
    type: 'about:blank',
    title: STATUS_TITLES[status] ?? 'Error',
    status,
    detail,
    code,
    requestId: requestContext.get()?.requestId,
    errors,
  });

  if (error instanceof AppError)
    return base(error.status, error.code, error.message, error.details);

  // Errors raised by express.json() (malformed JSON, body too large).
  const type = (error as { type?: string } | null)?.type;
  if (type === 'entity.parse.failed')
    return base(400, 'MALFORMED_JSON', 'Request body is not valid JSON');
  if (type === 'entity.too.large')
    return base(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');

  return base(500, 'INTERNAL_ERROR', 'Something went wrong');
}

export function errorHandler(logger: Logger, tracker: ErrorTracker): ErrorRequestHandler {
  return (error, _req, res, _next) => {
    const problem = toProblem(error);
    if (problem.status >= 500) {
      logger.error('Unhandled error', { err: error });
      tracker.capture(error, { requestId: problem.requestId });
    }
    res.status(problem.status).type('application/problem+json').json(problem);
  };
}

export const notFoundHandler: RequestHandler = (_req, _res, next) =>
  next(new NotFoundError('Route'));
