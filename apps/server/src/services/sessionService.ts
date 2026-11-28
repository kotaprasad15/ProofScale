import { db, sessions, users } from '@proofscale/db';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { SessionSecurity } from '@proofscale/shared';

export function headerValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function parseCookies(value?: string): Record<string, string> {
  const result: Record<string, string> = Object.create(null);
  for (const part of (value || '').split(';')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    try { result[part.slice(0, separator).trim()] = decodeURIComponent(part.slice(separator + 1).trim()); } catch {}
  }
  return result;
}

/** The only identity resolver for HTTP, tRPC, presence, and notification streams. */
export async function resolveSession(req: { headers?: Record<string, unknown> }) {
  const authorization = headerValue(req.headers?.authorization);
  const bearer = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const cookie = parseCookies(headerValue(req.headers?.cookie))[SessionSecurity.COOKIE_NAME];
  // An explicit Authorization header never falls back to another identity.
  const token = authorization ? bearer : cookie;
  if (!token || token.length > 256) return null;
  const [row] = await db.select({ session: sessions, user: users })
    .from(sessions).innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.sessionTokenHash, SessionSecurity.hashSessionToken(token)),
      isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())));
  if (!row) return null;
  if (process.env.NODE_ENV === 'production' && ['usr_admin_01', 'usr_tester_01'].includes(row.user.id)) return null;
  return { ...row, authType: authorization ? 'bearer' as const : 'cookie' as const };
}
