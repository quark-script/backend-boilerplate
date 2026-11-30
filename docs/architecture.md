# Architecture

## Layers

Ports and adapters, enforced by lint rules.

```mermaid
flowchart TB
  subgraph entry["Entry points"]
    server["server.ts<br/>HTTP API"]
    worker["worker.ts<br/>background jobs"]
  end

  container["container.ts<br/>composition root"]

  subgraph modules["src/modules: features"]
    feature["endpoints · services · repositories"]
  end

  subgraph core["src/core: framework-free"]
    ports["ports · errors · endpoint contract · roles"]
  end

  subgraph infra["src/infra: adapters"]
    adapters["http · jobs · auth · email · storage<br/>logger · hashing · observability"]
  end

  libs[("Express · pg-boss · Better Auth · pino<br/>argon2 · S3 · SES / Resend · Sentry")]

  server --> container
  worker --> container
  container -- "registers" --> modules
  container -- "creates" --> infra
  modules -- "depends only on" --> core
  infra -- "implements" --> core
  infra -- "wraps" --> libs
```

Rules (Biome `noRestrictedImports` fails the build if broken):

- `src/core` has no dependencies except Zod and Node built-ins. It defines the ports: `Logger`, `JobQueue`, `EmailSender`, `FileStorage`, `PasswordHasher`, `ErrorTracker`, `UnitOfWork`, `AuthService`, and the `defineEndpoint` contract.
- `src/modules` never imports a library or `src/infra`. Express, pino, pg-boss, Better Auth, AWS, Scalar, React Email and argon2 are all hidden behind ports. The two intended exceptions: **Zod** (the schema language) and **Drizzle** (only in `*.table.ts` and repositories).
- `src/infra` holds one adapter per library. Swapping a vendor means writing one adapter and changing one line in `container.ts`.
- `src/container.ts` is the only place that knows which adapter implements which port.

Patterns used: composition root / dependency injection (plain factory functions, no decorators), repository, service layer, unit of work (`db.run()` uses AsyncLocalStorage so services do not pass transactions around), adapter, strategy (email providers), module registry, typed error hierarchy.

## Request flow

```mermaid
flowchart LR
  req(["Request"]) --> track["Request id<br/>+ logging"] --> cors["CORS"] --> helmet["helmet"] --> limit["Rate limit<br/>(Postgres)"]

  limit -- "/api/auth/*" --> allow["Route<br/>allowlist"] --> ba["Better Auth"]
  limit -- "/api/v1/*" --> json["JSON body"] --> csrf["CSRF<br/>origin check"] --> guard["Auth guard<br/>roles · permissions"] --> validate["Validate<br/>params · query · body"] --> handler["Handler"] --> out["Validate + strip<br/>response"]

  guard -. "error" .-> problem["Problem details<br/>(RFC 9457)"]
  validate -. "error" .-> problem
  handler -. "error" .-> problem
```

## Folder structure

```
src/
  app.ts                 buildApp(): app + container, no listen (reuse for serverless)
  server.ts              HTTP server + graceful shutdown
  worker.ts              background job worker
  container.ts           composition root and module registry
  config/env.ts          Zod validated environment (fail fast)
  core/                  framework-free: ports, errors, endpoint contract, RBAC, request context
  db/                    pool, transaction context, migrate, seed, migrations/
  infra/                 adapters: auth, email (+ React Email templates), hashing, http, jobs,
                         logger, observability, storage
  modules/
    health/              /health (liveness), /ready (readiness)
    auth/                /api/v1/me (Better Auth serves /api/auth/*)
    projects/            complete example: table, schema, repository, service, module, tests
    audit/               audit log: table, recorder, GET /api/v1/audit-logs (superadmin)
    notifications/       email.send job (retryable)
    uploads/             S3 pre-signed URLs (optional)
    webhooks/            signature + idempotency + retry pattern (optional)
tests/                   global setup (Testcontainers), helpers, app and auth tests
plop/templates/          module generator templates
```

File naming per module: `x.table.ts` (Drizzle table, picked up by drizzle-kit), `x.schema.ts` (Zod DTOs via drizzle-zod), `x.repository.ts` (SQL), `x.service.ts` (business rules), `x.module.ts` (endpoints + jobs), `*.test.ts`.
