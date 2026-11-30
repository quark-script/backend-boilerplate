# Testing

```bash
pnpm test
```

- `tests/global-setup.ts` starts one Postgres 18 container (Testcontainers) per run and applies migrations. In CI, `TEST_DATABASE_URL` points at a service container instead.
- Unit tests: services against in-memory fakes (`project.service.test.ts`).
- Integration tests: real HTTP stack + database via supertest, with in-memory jobs and an optional fake `AuthService` (`project.http.test.ts`).
- `tests/auth.test.ts` runs the real sign-up, verify, sign-in and `/me` flow.
