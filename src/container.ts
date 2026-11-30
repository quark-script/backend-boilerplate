import type { Env } from './config/env';
import type { AuthService } from './core/auth';
import type { AppModule } from './core/http';
import type { EmailSender, FileStorage, JobQueue } from './core/ports';
import { createDatabase } from './db/client';
import { createDbContext } from './db/context';
import { createAuth } from './infra/auth/better-auth';
import { createEmailSender } from './infra/email/senders';
import { argon2Hasher } from './infra/hashing/argon2';
import { createHttpApp } from './infra/http/app';
import { createPgBossJobs } from './infra/jobs/pg-boss';
import { createPino, toLogger } from './infra/logger/pino';
import { createErrorTracker } from './infra/observability/error-tracker';
import { createS3Storage } from './infra/storage/s3';
import { auditModule, createAuditLog, noopAuditLog } from './modules/audit/audit.module';
import { authModule } from './modules/auth/auth.module';
import { healthModule } from './modules/health/health.module';
import { notificationsModule, sendEmailJob } from './modules/notifications/notifications.module';
import { projectsModule } from './modules/projects/project.module';
import { uploadsModule } from './modules/uploads/uploads.module';
import { webhooksModule } from './modules/webhooks/webhooks.module';
// plop:imports

/** Replace any adapter, mainly for tests. */
export interface Overrides {
  jobs?: JobQueue;
  email?: EmailSender;
  storage?: FileStorage;
  authService?: AuthService;
}

/**
 * Composition root: the only place that knows which library implements which port.
 * To swap an adapter (pg-boss -> SQS, S3 -> GCS), change it here; modules stay untouched.
 */
export async function createContainer(env: Env, role: 'api' | 'worker', overrides: Overrides = {}) {
  const pino = createPino({ level: env.LOG_LEVEL, name: env.APP_NAME });
  const logger = toLogger(pino).child({ role });
  const database = createDatabase({
    url: env.DATABASE_URL,
    poolMax: env.DATABASE_POOL_MAX,
    ssl: env.DATABASE_SSL,
  });
  const db = createDbContext(database.db);
  const errorTracker = await createErrorTracker({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    logger,
  });

  const pgBoss = overrides.jobs
    ? null
    : createPgBossJobs({ connectionString: env.DATABASE_URL, logger, errorTracker, role });
  const jobs = overrides.jobs ?? (pgBoss as NonNullable<typeof pgBoss>).queue;
  const email = overrides.email ?? createEmailSender(env, logger);

  const audit = env.AUDIT_ENABLED ? createAuditLog(db) : noopAuditLog;

  const auth = env.AUTH_ENABLED
    ? createAuth({
        env,
        db: database.db,
        hasher: argon2Hasher,
        audit,
        logger,
        sendEmail: (message) => jobs.add(sendEmailJob, message),
      })
    : null;
  const authService = overrides.authService ?? auth?.service ?? null;

  const storage =
    overrides.storage ??
    (env.UPLOADS_ENABLED
      ? createS3Storage({
          bucket: env.S3_BUCKET ?? '',
          region: env.AWS_REGION ?? '',
          endpoint: env.S3_ENDPOINT,
        })
      : null);

  // ---- Module registry: remove a line to remove a feature. ----
  const modules: AppModule[] = [
    healthModule({ checks: { database: database.ping } }),
    notificationsModule({ email }),
    projectsModule({ db, jobs, audit, logger, webUrl: env.WEB_URL }),
    // plop:modules
  ];
  if (authService) modules.push(authModule());
  if (env.AUDIT_ENABLED) modules.push(auditModule({ db }));
  if (storage) modules.push(uploadsModule({ storage }));
  if (env.WEBHOOKS_ENABLED) {
    modules.push(webhooksModule({ db, jobs, logger, secret: env.WEBHOOK_SECRET ?? '' }));
  }

  const handlers = modules.flatMap((module) => module.jobs ?? []);

  return {
    env,
    logger,
    errorTracker,
    db,
    auth,
    modules,
    handlers,

    async start() {
      if (!pgBoss) return;
      await pgBoss.start(handlers.map((handler) => handler.job));
      if (role === 'worker') await pgBoss.runner.start(handlers);
    },

    async stop() {
      await pgBoss?.stop();
      await database.close();
      await errorTracker.flush();
    },

    createApp: () =>
      createHttpApp({
        env,
        db: database.db,
        pino,
        logger,
        errorTracker,
        modules,
        auth: authService
          ? {
              service: authService,
              handler: auth?.handler,
              openApi: auth?.openApi,
              exposes: auth?.exposes,
            }
          : null,
      }),
  };
}

export type Container = Awaited<ReturnType<typeof createContainer>>;
