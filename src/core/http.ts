import { z } from 'zod';
import type { AuthSession, AuthUser, Permission, Role } from './auth';
import type { JobHandler } from './ports/jobs';

/**
 * Framework-free endpoint definition. Modules describe what an endpoint accepts and returns;
 * the HTTP adapter (src/infra/http) turns it into a route, validates input and output,
 * enforces auth, and generates the OpenAPI document from the same schemas.
 */

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** `true` = any signed-in user. An object also checks roles (any of) and permissions (all of). */
export type AuthRequirement = boolean | { roles?: Role[]; permissions?: Permission[] };

type Output<T> = T extends z.ZodType ? z.output<T> : undefined;

export interface EndpointContext<P, Q, B, A extends AuthRequirement | undefined> {
  params: P;
  query: Q;
  body: B;
  user: A extends false | undefined ? AuthUser | null : AuthUser;
  session: A extends false | undefined ? AuthSession | null : AuthSession;
  requestId: string;
  ip: string | undefined;
  header(name: string): string | undefined;
  /** Raw request body. Only set when the endpoint has `rawBody: true` (webhooks). */
  rawBody: Buffer | undefined;
}

export interface Endpoint<
  P extends z.ZodType | undefined = undefined,
  Q extends z.ZodType | undefined = undefined,
  B extends z.ZodType | undefined = undefined,
  R extends z.ZodType | undefined = undefined,
  A extends AuthRequirement | undefined = undefined,
> {
  method: HttpMethod;
  /** Express style path, e.g. `/projects/:id`. */
  path: string;
  summary: string;
  description?: string;
  tags?: string[];
  auth?: A;
  rawBody?: boolean;
  request?: { params?: P; query?: Q; body?: B };
  /** Omit `schema` for an empty 204 response. */
  response: { status?: number; description?: string; schema?: R };
  handler(
    ctx: EndpointContext<Output<P>, Output<Q>, Output<B>, A>,
  ): Promise<R extends z.ZodType ? z.input<R> : undefined>;
}

// biome-ignore lint/suspicious/noExplicitAny: erased type used for registries.
export type AnyEndpoint = Endpoint<any, any, any, any, any>;

export const defineEndpoint = <
  P extends z.ZodType | undefined = undefined,
  Q extends z.ZodType | undefined = undefined,
  B extends z.ZodType | undefined = undefined,
  R extends z.ZodType | undefined = undefined,
  const A extends AuthRequirement | undefined = undefined,
>(
  endpoint: Endpoint<P, Q, B, R, A>,
): AnyEndpoint => endpoint;

/** A feature module: its HTTP endpoints and background job handlers. */
export interface AppModule {
  name: string;
  /** Route prefix. Defaults to `/api/v1`. */
  prefix?: string;
  endpoints?: AnyEndpoint[];
  jobs?: JobHandler[];
}

// ---------- Shared schemas ----------

/** Dates go out as ISO strings. Accepts a Date in the handler, documents `string (date-time)`. */
export const isoDateTime = z
  .date()
  .transform((date) => date.toISOString())
  .pipe(z.iso.datetime());

export const idParams = z.object({ id: z.uuid() });

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const pageMeta = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

export type PageMeta = z.infer<typeof pageMeta>;

/** Success envelope: `{ data }`. */
export const envelope = <T extends z.ZodType>(data: T) => z.object({ data });

/** Paginated envelope: `{ data: [], meta }`. */
export const paginated = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item), meta: pageMeta });

export const toPageMeta = (page: number, pageSize: number, total: number): PageMeta => ({
  page,
  pageSize,
  total,
  totalPages: Math.ceil(total / pageSize),
});
