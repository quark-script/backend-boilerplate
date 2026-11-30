import { timingSafeEqual } from 'node:crypto';
import { Scalar } from '@scalar/express-api-reference';
import { type RequestHandler, Router } from 'express';
import { createDocument, type ZodOpenApiPathsObject } from 'zod-openapi';
import type { AppModule } from '../../core/http';
import { problemSchema } from './problem';

/** Builds the OpenAPI 3.1 document from the same Zod schemas used for validation. */
export function buildOpenApiDocument(
  modules: AppModule[],
  info: { title: string; version: string },
) {
  const paths: ZodOpenApiPathsObject = {};

  for (const module of modules) {
    const prefix = module.prefix ?? '/api/v1';
    for (const endpoint of module.endpoints ?? []) {
      const path = (prefix + endpoint.path).replace(/:(\w+)/g, '{$1}');
      const { params, query, body } = endpoint.request ?? {};
      const { schema, status, description } = endpoint.response;
      paths[path] ??= {};
      paths[path][endpoint.method] = {
        summary: endpoint.summary,
        description: endpoint.description,
        tags: endpoint.tags ?? [module.name],
        security: endpoint.auth ? [{ session: [] }] : undefined,
        requestParams: { ...(params && { path: params }), ...(query && { query }) },
        requestBody: body ? { content: { 'application/json': { schema: body } } } : undefined,
        responses: {
          [String(status ?? (schema ? 200 : 204))]: {
            description: description ?? 'Success',
            content: schema ? { 'application/json': { schema } } : undefined,
          },
          default: {
            description: 'Error (RFC 9457 problem details)',
            content: { 'application/problem+json': { schema: problemSchema } },
          },
        },
      };
    }
  }

  return createDocument({
    openapi: '3.1.0',
    info,
    paths,
    components: {
      securitySchemes: {
        session: { type: 'apiKey', in: 'cookie', name: 'better-auth.session_token' },
      },
    },
  });
}

/** The parts of an external OpenAPI document (Better Auth) that are merged into ours. */
export interface OpenApiFragment {
  paths?: Record<string, object>;
  components?: { schemas?: Record<string, unknown> };
}

type Operation = { tags?: string[]; security?: unknown };

type OpenApiDocument = ReturnType<typeof buildOpenApiDocument>;

/**
 * Adds externally generated routes under `prefix`, tagged `Auth` (or `Auth / <plugin>`).
 * Our own schemas win on name clashes.
 */
export function mergeOpenApi(
  base: OpenApiDocument,
  fragment: OpenApiFragment,
  prefix: string,
  tag: string,
  include: (path: string) => boolean = () => true,
): OpenApiDocument {
  const paths = { ...base.paths };
  for (const [path, item] of Object.entries(fragment.paths ?? {})) {
    if (!include(path)) continue;
    const operations = Object.fromEntries(
      Object.entries(item as Record<string, Operation>).map(([method, operation]) => {
        const sub = operation.tags?.find((name) => name !== 'Default');
        const { security: _security, ...rest } = operation;
        return [method, { ...rest, tags: [sub ? `${tag} / ${sub}` : tag] }];
      }),
    );
    paths[prefix + path] = operations as (typeof paths)[string];
  }
  return {
    ...base,
    paths,
    components: {
      ...base.components,
      schemas: { ...fragment.components?.schemas, ...base.components?.schemas } as never,
    },
  };
}

function basicAuth(username: string, password: string): RequestHandler {
  const expected = Buffer.from(
    `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`,
  );
  return (req, res, next) => {
    const given = Buffer.from(req.headers.authorization ?? '');
    if (given.length === expected.length && timingSafeEqual(given, expected)) return next();
    res.setHeader('www-authenticate', 'Basic realm="docs"').status(401).end();
  };
}

/** Serves /docs (Scalar UI) and /docs/openapi.json. Protected by basic auth when credentials are set. */
export function createDocsRouter(
  getDocument: () => Promise<OpenApiDocument>,
  credentials?: { username?: string; password?: string },
): Router {
  let cached: Promise<OpenApiDocument> | undefined;
  const router = Router();
  if (credentials?.username && credentials.password) {
    router.use(basicAuth(credentials.username, credentials.password));
  }
  router.get('/openapi.json', async (_req, res) => {
    cached ??= getDocument().catch((error) => {
      cached = undefined;
      throw error;
    });
    res.json(await cached);
  });
  router.get(
    '/',
    Scalar({
      url: '/docs/openapi.json',
      // Plain docs only: no hosted AI chat, MCP promo, telemetry or Scalar developer toolbar.
      // Requests from "Test Request" go straight to this API (no Scalar proxy is configured).
      agent: { disabled: true },
      mcp: { disabled: true },
      telemetry: false,
      showDeveloperTools: 'never',
      hideClientButton: true,
      persistAuth: false,
    }),
  );
  return router;
}
