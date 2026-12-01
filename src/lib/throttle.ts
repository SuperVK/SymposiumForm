import { eq, lt, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { throttle } from "@/db/schema";

export type ThrottleRule = { limit: number; windowMs: number };

/** Attempts allowed per key in a fixed window, for the flows Better Auth's rate limiter does not see. */
export const RULES = {
  adminPerClient: { limit: 5, windowMs: 5 * 60 * 1000 },
  adminGlobal: { limit: 50, windowMs: 5 * 60 * 1000 },
  // Every attempt can send an email.
  join: { limit: 5, windowMs: 10 * 60 * 1000 },
} as const satisfies Record<string, ThrottleRule>;

const LONGEST_WINDOW_MS = Math.max(...Object.values(RULES).map((r) => r.windowMs));

/**
 * Counts an attempt for `key` and reports whether it is still within the rule's
 * limit for the current fixed window. One atomic upsert, done before the work it
 * guards, so parallel requests cannot slip past the limit.
 */
export async function registerAttempt(db: DB, key: string, rule: ThrottleRule, now: number = Date.now()): Promise<boolean> {
  // Rows older than every window carry no information; without this, every client address ever seen stays forever.
  await db.delete(throttle).where(lt(throttle.windowStart, now - LONGEST_WINDOW_MS));

  const expired = sql`${now} - ${throttle.windowStart} >= ${rule.windowMs}`;
  const [row] = await db
    .insert(throttle)
    .values({ key, count: 1, windowStart: now })
    .onConflictDoUpdate({
      target: throttle.key,
      set: {
        count: sql`CASE WHEN ${expired} THEN 1 ELSE ${throttle.count} + 1 END`,
        windowStart: sql`CASE WHEN ${expired} THEN ${now}::bigint ELSE ${throttle.windowStart} END`,
      },
    })
    .returning({ count: throttle.count });
  return row.count <= rule.limit;
}

export async function clearAttempts(db: DB, key: string) {
  await db.delete(throttle).where(eq(throttle.key, key));
}
