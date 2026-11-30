# Deployment

## Docker

Multi-stage, Alpine based, production dependencies only, non-root user, HTTP health check (disable it for worker containers, which have no HTTP server; monitor them through logs or queue metrics). One image, three commands:

```bash
docker build -t app .
docker run --env-file .env app node dist/db/migrate.js   # once per deploy, before rollout
docker run -p 3000:3000 --env-file .env app        # API (default)
docker run --env-file .env app node dist/worker.js # worker
```

## VM

```bash
pnpm install --frozen-lockfile && pnpm build && pnpm prune --prod
node dist/db/migrate.js
node --enable-source-maps dist/server.js    # and dist/worker.js
```

Run both under systemd (or PM2) with `Restart=always`, behind nginx or a load balancer. Set `TRUST_PROXY=1` so rate limiting sees real client IPs. `SIGTERM` triggers a graceful shutdown (in-flight requests and jobs finish).

## Serverless (later)

The app is already stateless (sessions, rate limits and jobs live in Postgres, files in S3) and `buildApp()` returns an Express app without listening. To add Lambda: create `src/lambda.ts` wrapping `buildApp()` with `@codegenie/serverless-express`, use RDS Proxy with `DATABASE_POOL_MAX=1`, and replace the pg-boss worker with an SQS `JobQueue` adapter plus EventBridge Scheduler for cron jobs.

## Production checklist

`NODE_ENV=production`, strong `AUTH_SECRET`, real `APP_URL` / `WEB_URL` / `CORS_ORIGINS` (https), `DATABASE_SSL=true`, `TRUST_PROXY`, a real `EMAIL_PROVIDER`, `SENTRY_DSN`, docs off or protected, at least one worker running.
