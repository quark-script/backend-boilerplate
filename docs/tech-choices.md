# Tech choices

All versions are the latest stable as of November 2026.

| Area          | Choice                                                   | Why                                                                                                        |
| ------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Runtime       | Node 26 LTS                                              | Native `fetch`, `crypto.randomUUID`, `--env-file`, `import.meta.main`; no dotenv or uuid packages          |
| Language      | TypeScript 7 (strict)                                    | Native compiler, roughly 10x faster type-checks                                                            |
| HTTP          | Express 5                                                | Async errors handled natively; largest ecosystem. Kept behind the endpoint contract, so it can be replaced |
| Validation    | Zod 4                                                    | One schema for validation, types, and OpenAPI                                                              |
| ORM           | Drizzle 0.45 + drizzle-kit + drizzle-zod                 | SQL-like, typed, light; schemas derive validation. (1.0 is still beta)                                     |
| Auth          | Better Auth 1.7                                          | Self-hosted, DB sessions, email flows and admin/RBAC built in                                              |
| Jobs          | pg-boss 12                                               | Reliable queue on the existing Postgres                                                                    |
| OpenAPI       | zod-openapi + Scalar                                     | Built on Zod 4 `.meta()`; Scalar is a modern docs UI                                                       |
| Logging       | pino + pino-http                                         | Fastest structured JSON logging                                                                            |
| Email         | React Email (bundled at build), SES / Resend via `fetch` | Components for templates; no heavy SDKs in production                                                      |
| Build         | tsdown                                                   | Successor to tsup (Rolldown based); bundles entries, copies migrations                                     |
| Dev           | tsx                                                      | Fast TS execution and watch mode                                                                           |
| Lint/format   | Biome 2                                                  | One fast tool instead of ESLint + Prettier; also enforces architecture boundaries                          |
| Tests         | Vitest 5 + Testcontainers + supertest                    | Fast, and tests hit real Postgres                                                                          |
| Rate limiting | express-rate-limit with a Postgres store                 | Correct across instances without Redis; swap for Redis at scale                                            |
| Git hooks     | Husky + lint-staged + commitlint                         | Conventional commits, formatted code on every commit                                                       |
