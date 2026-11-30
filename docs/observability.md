# Observability

- **Logs:** pino JSON on stdout (collected by the platform: CloudWatch, Loki, Datadog). Every line in a request carries `requestId` and `userId`. Secrets (auth headers, cookies, passwords) are redacted. `LOG_LEVEL` sets the detail; `pnpm dev` pretty-prints.
- **Errors:** everything goes through the `ErrorTracker` port (Sentry when `SENTRY_DSN` is set and `@sentry/node` is installed, otherwise a no-op):
  - API: every 500, tagged with its `requestId` (clients only see the id, never stack traces).
  - Jobs: each failed attempt is logged (warning while retries remain); the final failure is logged as an error and reported.
  - Process: uncaught exceptions are reported, then the process exits for a clean restart; unhandled rejections are reported.
- **Health:** `/health` (liveness) and `/ready` (database reachable).
- **Audit log** (`audit_logs` table): a permanent record of who did what, separate from app logs.
  - Business actions: services call `audit.record({ action: 'project.deleted', resourceType: 'project', resourceId })`. Actor, role, IP and request id are filled in from the request. The entry is written in the same transaction as the change, so both commit or neither does.
  - Auth events are recorded automatically: sign-up, sign-in, failed sign-in (with the email tried), sign-out, password change and reset, and every admin action (role change, ban, impersonation, session revoke).
  - Passwords and tokens are never stored; auth metadata only keeps `userId`, `role` and `banReason`.
  - `GET /api/v1/audit-logs` (permission `audit:read`, superadmin by default) lists entries newest first, filterable by `actorId`, `action`, `resourceType`, `resourceId`.
  - Append-only: there is no update or delete code. Add a retention job if a project needs one.
