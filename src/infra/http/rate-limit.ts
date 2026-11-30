import { eq, lte, sql } from 'drizzle-orm';
import { type Options, rateLimit, type Store } from 'express-rate-limit';
import { TooManyRequestsError } from '../../core/errors';
import type { Database } from '../../db/client';
import { rateLimits } from './rate-limit.table';

/**
 * express-rate-limit store backed by Postgres. Keeps the app stateless without adding Redis.
 * Swap for a Redis store at high traffic; nothing else changes.
 */
class PostgresStore implements Store {
  private windowMs = 60_000;

  constructor(
    private readonly db: Database,
    readonly prefix: string,
  ) {}

  init(options: Options) {
    this.windowMs = options.windowMs;
  }

  async increment(key: string) {
    const expired = sql`${rateLimits.resetAt} <= now()`;
    const [row] = await this.db
      .insert(rateLimits)
      .values({
        key: this.prefix + key,
        hits: 1,
        resetAt: sql`now() + ${this.windowMs} * interval '1 millisecond'`,
      })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          hits: sql`case when ${expired} then 1 else ${rateLimits.hits} + 1 end`,
          resetAt: sql`case when ${expired} then excluded.reset_at else ${rateLimits.resetAt} end`,
        },
      })
      .returning({ hits: rateLimits.hits, resetAt: rateLimits.resetAt });

    // Occasionally clear expired rows so the table stays small.
    if (Math.random() < 0.01) {
      void this.db
        .delete(rateLimits)
        .where(lte(rateLimits.resetAt, sql`now()`))
        .catch(() => {});
    }
    return { totalHits: row?.hits ?? 1, resetTime: row?.resetAt };
  }

  async decrement(key: string) {
    await this.db
      .update(rateLimits)
      .set({ hits: sql`greatest(${rateLimits.hits} - 1, 0)` })
      .where(eq(rateLimits.key, this.prefix + key));
  }

  async resetKey(key: string) {
    await this.db.delete(rateLimits).where(eq(rateLimits.key, this.prefix + key));
  }
}

export function createRateLimiter(options: {
  db: Database;
  name: string;
  windowMs: number;
  limit: number;
}) {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: new PostgresStore(options.db, `${options.name}:`),
    handler: (_req, _res, next) => next(new TooManyRequestsError()),
  });
}
