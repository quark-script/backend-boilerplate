# Modules

## Adding a module

```bash
pnpm new:module          # e.g. name "invoice", plural "invoices"
pnpm lint:fix
pnpm db:generate && pnpm db:migrate
```

This creates `src/modules/invoices/` (table, schema, repository, service, module, HTTP test) and registers it in `container.ts`. Then add your fields to the table, rules to the service, and permissions to `ROLE_PERMISSIONS` in `src/core/auth.ts`. Use `src/modules/projects` as the reference for ownership checks, filtering, soft deletes, transactions and jobs.

An endpoint is plain data, so it is validated, typed and documented from one definition:

```ts
defineEndpoint({
  method: 'post',
  path: '/projects',
  summary: 'Create a project',
  auth: { permissions: ['project:write'] },
  request: { body: createProjectBody },
  response: { status: 201, schema: envelope(projectSchema) },
  handler: async ({ user, body }) => ({ data: await service.create(user, body) }),
});
```

## Optional modules

| Module         | Enable                                                                                | Remove completely                                                                 |
| -------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Auth           | `AUTH_ENABLED=true` (default)                                                         | delete `infra/auth`, `modules/auth`, their lines in `container.ts`                |
| Uploads (S3)   | `UPLOADS_ENABLED=true`, `S3_BUCKET`, `AWS_REGION`                                     | delete `modules/uploads`, `infra/storage`                                         |
| Webhooks       | `WEBHOOKS_ENABLED=true`, `WEBHOOK_SECRET`                                             | delete `modules/webhooks`                                                         |
| Audit log      | `AUDIT_ENABLED=true` (default)                                                        | delete `modules/audit`, its lines in `container.ts`, and the `audit.record` calls |
| Email          | `EMAIL_PROVIDER=console\|ses\|resend`                                                 | n/a (console in dev)                                                              |
| Error tracking | `SENTRY_DSN` and `pnpm add @sentry/node`                                              | n/a (no-op when unset)                                                            |
| API docs       | on outside production; `DOCS_ENABLED`, `DOCS_USERNAME`/`DOCS_PASSWORD` for basic auth | delete `infra/http/docs.ts` usage                                                 |

Required variables for each feature are validated at startup, so a misconfigured deploy fails immediately with a readable message.
