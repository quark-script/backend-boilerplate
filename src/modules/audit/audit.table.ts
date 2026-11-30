import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Append-only: the app only ever inserts here. */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid().primaryKey().defaultRandom(),
    actorId: text(),
    actorRole: text(),
    action: text().notNull(),
    resourceType: text().notNull(),
    resourceId: text(),
    metadata: jsonb().$type<Record<string, unknown>>(),
    ip: text(),
    requestId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index().on(table.actorId),
    index().on(table.resourceType, table.resourceId),
    index().on(table.action),
    index().on(table.createdAt),
  ],
);
