import { z } from 'zod';

const csv = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    APP_NAME: z.string().default('ts-boilerplate'),
    /** Public base URL of this API, used for links in emails and auth callbacks. */
    APP_URL: z.url().default('http://localhost:3000'),
    /** Frontend URL, used for links the user clicks (verify email, reset password). */
    WEB_URL: z.url().default('http://localhost:5173'),
    CORS_ORIGINS: csv.default(['http://localhost:5173']),
    /** Number of proxies in front of the app (load balancer, nginx). Needed for correct client IPs. */
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),

    DATABASE_URL: z.url(),
    DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
    DATABASE_SSL: z.stringbool().default(false),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),

    DOCS_ENABLED: z.stringbool().optional(),
    DOCS_USERNAME: z.string().optional(),
    DOCS_PASSWORD: z.string().optional(),

    AUTH_ENABLED: z.stringbool().default(true),
    AUTH_SECRET: z.string().min(32).optional(),
    AUTH_REQUIRE_EMAIL_VERIFICATION: z.stringbool().default(true),

    EMAIL_PROVIDER: z.enum(['console', 'ses', 'resend']).default('console'),
    EMAIL_FROM: z.string().default('App <no-reply@example.com>'),
    RESEND_API_KEY: z.string().optional(),
    AWS_REGION: z.string().optional(),

    UPLOADS_ENABLED: z.stringbool().default(false),
    S3_BUCKET: z.string().optional(),
    S3_ENDPOINT: z.url().optional(),

    WEBHOOKS_ENABLED: z.stringbool().default(false),
    WEBHOOK_SECRET: z.string().min(16).optional(),

    AUDIT_ENABLED: z.stringbool().default(true),

    SENTRY_DSN: z.url().optional(),
  })
  .superRefine((env, ctx) => {
    const require = (when: boolean, key: keyof typeof env, reason: string) => {
      if (when && !env[key])
        ctx.addIssue({ code: 'custom', path: [key], message: `Required ${reason}` });
    };
    require(env.AUTH_ENABLED, 'AUTH_SECRET', 'when AUTH_ENABLED=true');
    require(env.EMAIL_PROVIDER === 'resend', 'RESEND_API_KEY', 'when EMAIL_PROVIDER=resend');
    require(env.EMAIL_PROVIDER === 'ses', 'AWS_REGION', 'when EMAIL_PROVIDER=ses');
    require(env.UPLOADS_ENABLED, 'S3_BUCKET', 'when UPLOADS_ENABLED=true');
    require(env.UPLOADS_ENABLED, 'AWS_REGION', 'when UPLOADS_ENABLED=true');
    require(env.WEBHOOKS_ENABLED, 'WEBHOOK_SECRET', 'when WEBHOOKS_ENABLED=true');
  })
  .transform((env) => ({
    ...env,
    DOCS_ENABLED: env.DOCS_ENABLED ?? env.NODE_ENV !== 'production',
    isProduction: env.NODE_ENV === 'production',
  }));

export type Env = z.infer<typeof envSchema>;

/** Validates environment variables once at startup. Throws with a readable report (fail fast). */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
