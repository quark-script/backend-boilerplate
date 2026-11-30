# CLAUDE.md

Guidance for Claude Code in this repository. See README.md and docs/ for full documentation.

## Commands

- `nvm use` (Node 26), pnpm 12
- `pnpm dev` / `pnpm dev:worker`: API / worker in watch mode
- `pnpm typecheck`, `pnpm lint` (`lint:fix`), `pnpm test`, `pnpm build`
- `pnpm db:generate` after changing any `*.table.ts`, then `pnpm db:migrate`
- `pnpm new:module`: scaffold a CRUD module

## Architecture rules

- `src/core`: framework-free (ports, errors, endpoint contract, roles and permissions). Only Zod and Node built-ins.
- `src/modules`: features. Never import a library or `src/infra`; depend on ports from `src/core`. Exceptions: Zod, and Drizzle in `*.table.ts` and repositories. Biome enforces this.
- `src/infra`: one adapter per library. Wire adapters and register modules only in `src/container.ts`.
- Endpoints use `defineEndpoint` (validation, auth, OpenAPI from one definition). Throw typed errors from `src/core/errors.ts`.
- Services check permissions (`hasPermission`), not role names. Ownership rules live in services.
- Business changes that matter get `audit.record(...)` inside the same `uow.run(...)`.
- New auth routes must be added to `EXPOSED_ROUTES` in `src/infra/auth/better-auth.ts`.
- Keep it stateless: no in-memory state, no local files. Prefer native Node APIs over new packages.

## Conventions

- Run `pnpm typecheck`, `pnpm lint` and `pnpm test` before calling a change done.
- No em dashes anywhere (code, docs, messages).
- Conventional Commits, lowercase imperative subject (enforced by commitlint).
- Commit only when asked. No `Co-Authored-By: Claude` trailer, and no mention of Claude, AI or tooling in commits or PRs.
