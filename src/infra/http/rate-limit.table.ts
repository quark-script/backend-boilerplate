import { integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/** Shared rate limit counters, so limits hold across every instance of the app. */
export const rateLimits = pgTable('rate_limits', {
  key: text().primaryKey(),
  hits: integer().notNull(),
  resetAt: timestamp({ withTimezone: true }).notNull(),
});
