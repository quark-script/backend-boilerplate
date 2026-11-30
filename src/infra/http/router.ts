import { type Request, Router } from 'express';
import type { z } from 'zod';
import { type AuthService, type AuthSession, hasPermission } from '../../core/auth';
import { requestContext } from '../../core/context';
import { ForbiddenError, UnauthorizedError, ValidationError } from '../../core/errors';
import type { AnyEndpoint, AuthRequirement } from '../../core/http';

export type RawBodyRequest = Request & { rawBody?: Buffer };

function toHeaders(req: Request): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) for (const item of value) headers.append(key, item);
    else if (value !== undefined) headers.set(key, value);
  }
  return headers;
}

function parse(location: string, schema: z.ZodType | undefined, value: unknown) {
  if (!schema) return value;
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ValidationError(
      result.error.issues.map((issue) => ({
        path: [location, ...issue.path].join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}

function authorize(requirement: AuthRequirement, session: AuthSession | null) {
  if (!session) throw new UnauthorizedError();
  if (typeof requirement !== 'object') return;
  const { role } = session.user;
  if (requirement.roles && !requirement.roles.includes(role)) throw new ForbiddenError();
  if (requirement.permissions?.some((permission) => !hasPermission(role, permission))) {
    throw new ForbiddenError();
  }
}

/**
 * Turns framework-free endpoint definitions into an Express router:
 * auth, input validation, handler call, output validation (unknown fields are stripped).
 */
export function createRouter(endpoints: AnyEndpoint[], auth: AuthService | null): Router {
  const router = Router();

  for (const endpoint of endpoints) {
    router[endpoint.method](endpoint.path, async (req: RawBodyRequest, res) => {
      let session: AuthSession | null = null;
      if (endpoint.auth) {
        session = auth ? await auth.getSession(toHeaders(req)) : null;
        authorize(endpoint.auth, session);
        const ctx = requestContext.get();
        if (ctx && session) {
          ctx.userId = session.user.id;
          ctx.userRole = session.user.role;
        }
      }

      const result = await endpoint.handler({
        params: parse('params', endpoint.request?.params, req.params),
        query: parse('query', endpoint.request?.query, req.query),
        body: parse('body', endpoint.request?.body, req.body),
        session,
        user: session?.user ?? null,
        requestId: requestContext.get()?.requestId ?? '',
        ip: req.ip,
        header: (name: string) => req.get(name),
        rawBody: endpoint.rawBody ? req.rawBody : undefined,
      });

      const { schema, status } = endpoint.response;
      if (!schema) {
        res.status(status ?? 204).end();
        return;
      }
      const output = schema.safeParse(result);
      if (!output.success) {
        throw new Error(
          `Response validation failed for ${endpoint.method.toUpperCase()} ${endpoint.path}`,
          {
            cause: output.error,
          },
        );
      }
      res.status(status ?? 200).json(output.data);
    });
  }
  return router;
}
