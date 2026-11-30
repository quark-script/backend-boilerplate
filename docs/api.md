# API conventions

- Versioned under `/api/v1`. Add `/api/v2` by giving a module `prefix: '/api/v2'`.
- Success: `{ "data": ... }`, lists: `{ "data": [], "meta": { page, pageSize, total, totalPages } }`.
- Errors: [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem details, `application/problem+json`, always with `code` and `requestId`. Validation errors list each field (`body.name`).
- Throw typed errors from services (`NotFoundError`, `ForbiddenError`, `ConflictError`...). Unknown errors become a 500 and are sent to the error tracker.
- Responses are validated and stripped against their schema, so internal fields never leak.
- OpenAPI 3.1 is generated from the same Zod schemas: `/docs` (Scalar UI) and `/docs/openapi.json`.
- Every response carries `x-request-id`; send one to correlate logs across services.
