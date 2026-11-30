# backend-boilerplate

Production-ready Node.js backend starter: TypeScript, Express 5, PostgreSQL with Drizzle, Better Auth and pg-boss.
Modular and stateless; the same build runs on a VM or in Docker.

## Quick start

Requirements: Node 26 (`nvm use`), pnpm 12 (`npm i -g pnpm@12`), Docker.

```bash
pnpm install
cp .env.example .env              # then set AUTH_SECRET: openssl rand -base64 32
docker compose up -d postgres     # database only
pnpm db:migrate
pnpm db:seed                      # superadmin@example.com / admin-password-123
pnpm dev                          # API on http://localhost:3000, docs on /docs
pnpm dev:worker                   # second terminal: runs background jobs
```

Full stack in containers (Postgres, migrations, API, worker): `docker compose up --build`.

## Scripts

| Script                                                 | What it does                                                  |
| ------------------------------------------------------ | ------------------------------------------------------------- |
| `pnpm dev` / `pnpm dev:worker`                         | API / worker in watch mode (tsx), pretty logs                 |
| `pnpm build`                                           | Bundle to `dist/` with tsdown (server, worker, migrate, seed) |
| `pnpm start` / `pnpm start:worker`                     | Run the build                                                 |
| `pnpm typecheck`                                       | `tsc --noEmit` (TypeScript 7)                                 |
| `pnpm lint` / `pnpm lint:fix`                          | Biome lint + format                                           |
| `pnpm test` / `pnpm test:watch` / `pnpm test:coverage` | Vitest (starts a Postgres container)                          |
| `pnpm db:generate`                                     | Create a migration from table changes                         |
| `pnpm db:migrate` / `pnpm db:seed` / `pnpm db:studio`  | Apply migrations / seed dev data / browse data                |
| `pnpm new:module`                                      | Scaffold a CRUD module                                        |

## Documentation

- [Architecture](docs/architecture.md): layers, dependency rules, request flow, folder structure
- [Modules](docs/modules.md): adding a module, optional modules
- [Auth](docs/auth.md): routes, roles and permissions, sessions, CSRF
- [API conventions](docs/api.md): versioning, responses, errors, OpenAPI
- [Background jobs](docs/background-jobs.md): queue, retries, scheduled jobs
- [Observability](docs/observability.md): logs, error tracking, health, audit log
- [Testing](docs/testing.md)
- [Deployment](docs/deployment.md): Docker, VM, serverless notes, production checklist
- [Tech choices](docs/tech-choices.md)
