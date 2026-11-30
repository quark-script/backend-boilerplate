import { jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/** One row per received event. The primary key makes processing idempotent. */
export const webhookEvents = pgTable('webhook_events', {
  id: text().primaryKey(),
  source: text().notNull(),
  type: text().notNull(),
  payload: jsonb().notNull(),
  receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp({ withTimezone: true }),
});
