import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { toNodeHandler } from 'better-auth/node';
import { admin, openAPI } from 'better-auth/plugins';
import { adminAc, userAc } from 'better-auth/plugins/admin/access';
import type { Env } from '../../config/env';
import { type AuthService, toRole } from '../../core/auth';
import type { AuditLog, EmailMessage, Logger, PasswordHasher } from '../../core/ports';
import type { Database } from '../../db/client';
import type { OpenApiFragment } from '../http/docs';
import { authSchema } from './auth.table';

/**
 * Auth routes this app exposes, relative to /api/auth. Everything else Better Auth registers
 * (social login, account linking, OAuth tokens, change email, delete user, and routes added by
 * future upgrades) returns 404 and is hidden from /docs. Enabling a feature = add its routes here.
 */
const EXPOSED_ROUTES = [
  '/sign-up/email',
  '/sign-in/email',
  '/sign-out',
  '/get-session',
  '/verify-email',
  '/send-verification-email',
  '/request-password-reset',
  '/reset-password',
  '/reset-password/:token',
  '/change-password',
  '/update-user',
  '/list-sessions',
  '/revoke-session',
  '/revoke-sessions',
  '/revoke-other-sessions',
  '/ok',
  '/error',
  '/admin/*',
];

// `:param` matches one path segment, a trailing `/*` matches everything below.
const exposedPatterns = EXPOSED_ROUTES.map(
  (route) => new RegExp(`^${route.replace(/:\w+/g, '[^/]+').replace('/*', '/.+')}$`),
);

/** Accepts real paths (`/reset-password/abc`) and OpenAPI paths (`/reset-password/{token}`). */
export const isExposedAuthRoute = (path: string) => {
  const normalized = path.replace(/\{\w+\}/g, 'param');
  return exposedPatterns.some((pattern) => pattern.test(normalized));
};

/** Auth routes that are written to the audit log, and the action they record. */
const AUDITED_ROUTES: Record<string, string> = {
  '/sign-up/email': 'auth.sign-up',
  '/sign-in/email': 'auth.sign-in',
  '/sign-out': 'auth.sign-out',
  '/change-password': 'auth.password-changed',
  '/reset-password': 'auth.password-reset',
  '/admin/create-user': 'admin.user-created',
  '/admin/set-role': 'admin.role-changed',
  '/admin/set-user-password': 'admin.password-set',
  '/admin/ban-user': 'admin.user-banned',
  '/admin/unban-user': 'admin.user-unbanned',
  '/admin/impersonate-user': 'admin.impersonation-started',
  '/admin/stop-impersonating': 'admin.impersonation-stopped',
  '/admin/revoke-user-sessions': 'admin.sessions-revoked',
  '/admin/remove-user': 'admin.user-removed',
};

/** Safe request fields copied into audit metadata (never passwords or tokens). */
const AUDITED_FIELDS = ['userId', 'role', 'banReason'];

interface AuthOptions {
  env: Env;
  db: Database;
  hasher: PasswordHasher;
  audit: AuditLog;
  logger: Logger;
  /** Emails are queued, not sent inline: fast responses and no timing leaks. */
  sendEmail: (message: EmailMessage) => Promise<unknown>;
}

/**
 * Better Auth adapter. Routes live under /api/auth (sign-up/email, sign-in/email, sign-out,
 * verify-email, request-password-reset, reset-password, get-session, admin/*).
 * The rest of the app only sees the AuthService port.
 */
export function createAuth({ env, db, hasher, audit, logger, sendEmail }: AuthOptions) {
  const auth = betterAuth({
    appName: env.APP_NAME,
    baseURL: env.APP_URL,
    basePath: '/api/auth',
    secret: env.AUTH_SECRET,
    trustedOrigins: env.CORS_ORIGINS,
    database: drizzleAdapter(db, { provider: 'pg', schema: authSchema, usePlural: true }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      requireEmailVerification: env.AUTH_REQUIRE_EMAIL_VERIFICATION,
      revokeSessionsOnPasswordReset: true,
      password: {
        hash: (password) => hasher.hash(password),
        verify: ({ hash, password }) => hasher.verify(hash, password),
      },
      sendResetPassword: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          template: 'reset-password',
          props: { name: user.name, url },
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          template: 'verify-email',
          props: { name: user.name, url },
        });
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    plugins: [
      // Only superadmins can manage users (list, set role, ban, impersonate).
      // Every app role must be registered here; app permissions live in src/core/auth.ts.
      admin({
        roles: { superadmin: adminAc, admin: userAc, user: userAc },
        defaultRole: 'user',
        adminRoles: ['superadmin'],
      }),
      // Only used to merge auth routes into /docs. Its own HTTP routes are blocked in the app.
      openAPI({ disableDefaultReference: true }),
    ],
    hooks: {
      // Audit trail for auth events. Failed sign-ins are recorded too; other failures are not.
      after: createAuthMiddleware(async (ctx) => {
        const action = AUDITED_ROUTES[ctx.path];
        if (!action) return;
        const failed = ctx.context.returned instanceof APIError;
        if (failed && ctx.path !== '/sign-in/email') return;

        const body = (ctx.body ?? {}) as Record<string, unknown>;
        // The session user, or the account just created (sign-up without auto sign-in).
        const returned = ctx.context.returned as { user?: { id: string; role?: string } } | null;
        const user =
          ctx.context.newSession?.user ??
          ctx.context.session?.user ??
          (failed ? undefined : returned?.user);
        const metadata = Object.fromEntries(
          AUDITED_FIELDS.filter((key) => body[key] !== undefined).map((key) => [key, body[key]]),
        );
        await audit
          .record({
            action: failed ? `${action}-failed` : action,
            resourceType: 'user',
            resourceId: (body.userId as string | undefined) ?? user?.id ?? null,
            actorId: user?.id ?? null,
            actorRole: (user as { role?: string } | undefined)?.role ?? null,
            metadata: failed ? { email: body.email } : metadata,
          })
          .catch((error) => logger.error('Audit log write failed', { err: error, action }));
      }),
    },
    // Rate limiting is done by the shared, Postgres backed limiter in the HTTP layer.
    rateLimit: { enabled: false },
    advanced: { useSecureCookies: env.isProduction },
  });

  const service: AuthService = {
    async getSession(headers) {
      const result = await auth.api.getSession({ headers });
      if (!result) return null;
      const { session, user } = result;
      return {
        id: session.id,
        expiresAt: session.expiresAt,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: toRole(user.role),
          emailVerified: user.emailVerified,
        },
      };
    },
  };

  return {
    service,
    handler: toNodeHandler(auth),
    exposes: isExposedAuthRoute,
    api: auth.api,
    /** OpenAPI document for the /api/auth routes, generated server side. */
    openApi: (): Promise<OpenApiFragment> => auth.api.generateOpenAPISchema(),
  };
}

export type Auth = ReturnType<typeof createAuth>;
