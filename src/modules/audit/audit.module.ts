import { and, desc, eq, type SQL } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { requestContext } from '../../core/context';
import {
  type AppModule,
  defineEndpoint,
  isoDateTime,
  paginated,
  paginationQuery,
  toPageMeta,
} from '../../core/http';
import type { AuditLog } from '../../core/ports';
import type { DbContext } from '../../db/context';
import { auditLogs } from './audit.table';

/**
 * Database audit log. Actor, role, IP and request id come from the request context.
 * Writes use the current transaction, so an action and its audit entry commit or roll back together.
 */
export function createAuditLog(db: DbContext): AuditLog {
  return {
    async record({ action, resourceType, resourceId, actorId, actorRole, metadata }) {
      const ctx = requestContext.get();
      await db.db.insert(auditLogs).values({
        action,
        resourceType,
        resourceId: resourceId ?? null,
        actorId: actorId !== undefined ? actorId : (ctx?.userId ?? null),
        actorRole: actorRole !== undefined ? actorRole : (ctx?.userRole ?? null),
        metadata: metadata ?? null,
        ip: ctx?.ip ?? null,
        requestId: ctx?.requestId ?? null,
      });
    },
  };
}

export const noopAuditLog: AuditLog = { record: async () => {} };

const auditLogSchema = createSelectSchema(auditLogs, {
  createdAt: isoDateTime,
  metadata: z.record(z.string(), z.unknown()).nullable(),
}).meta({ id: 'AuditLog' });

const listQuery = paginationQuery.extend({
  actorId: z.string().optional(),
  action: z.string().optional(),
  resourceType: z.string().optional(),
  resourceId: z.string().optional(),
});

export function auditModule(deps: { db: DbContext }): AppModule {
  return {
    name: 'audit',
    endpoints: [
      defineEndpoint({
        method: 'get',
        path: '/audit-logs',
        summary: 'List audit log entries (newest first)',
        tags: ['Audit'],
        auth: { permissions: ['audit:read'] },
        request: { query: listQuery },
        response: { schema: paginated(auditLogSchema) },
        handler: async ({ query }) => {
          const filters: (SQL | undefined)[] = [
            query.actorId ? eq(auditLogs.actorId, query.actorId) : undefined,
            query.action ? eq(auditLogs.action, query.action) : undefined,
            query.resourceType ? eq(auditLogs.resourceType, query.resourceType) : undefined,
            query.resourceId ? eq(auditLogs.resourceId, query.resourceId) : undefined,
          ];
          const where = and(...filters);
          const data = await deps.db.db
            .select()
            .from(auditLogs)
            .where(where)
            .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
            .limit(query.pageSize)
            .offset((query.page - 1) * query.pageSize);
          const total = await deps.db.db.$count(auditLogs, where);
          return { data, meta: toPageMeta(query.page, query.pageSize, total) };
        },
      }),
    ],
  };
}
