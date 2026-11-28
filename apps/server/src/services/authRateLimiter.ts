import crypto from 'node:crypto';
import { db, authRateLimits } from '@proofscale/db';
import { lt, sql } from 'drizzle-orm';

let lastCleanup = 0;

/** Atomic counters shared by every API instance; identifiers are hashed before storage. */
export async function consumeAuthRateLimit(scope: string, identifier: string, limit: number, windowMs = 15 * 60_000): Promise<boolean> {
  const now = Date.now();
  const key = crypto.createHash('sha256').update(scope + ':' + identifier).digest('hex');
  const cutoff = now - windowMs;
  const [row] = await db.insert(authRateLimits).values({ key, count: 1, windowStartedAt: now })
    .onConflictDoUpdate({ target: authRateLimits.key, set: {
      count: sql`CASE WHEN ${authRateLimits.windowStartedAt} <= ${cutoff} THEN 1 ELSE ${authRateLimits.count} + 1 END`,
      windowStartedAt: sql`CASE WHEN ${authRateLimits.windowStartedAt} <= ${cutoff} THEN ${now} ELSE ${authRateLimits.windowStartedAt} END`
    } }).returning({ count: authRateLimits.count });
  if (now - lastCleanup > 60_000) {
    lastCleanup = now;
    await db.delete(authRateLimits).where(lt(authRateLimits.windowStartedAt, now - 24 * 60 * 60_000));
  }
  return row.count <= limit;
}

export async function allowPasswordReset(ip: string, email: string): Promise<boolean> {
  const network = await consumeAuthRateLimit('reset-ip', ip, 5);
  const account = await consumeAuthRateLimit('reset-email', email, 3);
  return network && account;
}
