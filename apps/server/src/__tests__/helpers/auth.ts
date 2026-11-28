import { createContext } from '../../context.js';
import { db, users, sessions } from '@proofscale/db';
import { SessionSecurity } from '@proofscale/shared';
import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';

/** Explicit test fixture: issues a real DB session instead of relying on production identity headers. */
export async function createFixtureContext({ req, res }: { req: any; res?: any }) {
  const id = req?.headers?.['x-user-id'];
  if (typeof id !== 'string') return createContext({ req, res });
  const [existing] = await db.select().from(users).where(eq(users.id, id));
  if (!existing) await db.insert(users).values({ id, email: req.headers['x-user-email'] || `${id}@test.invalid`, role: 'member', onboardingStatus: 'completed' });
  const token = SessionSecurity.generateSessionToken();
  await db.insert(sessions).values({ id: `sess_${crypto.randomUUID()}`, userId: id, sessionTokenHash: SessionSecurity.hashSessionToken(token),
    csrfToken: SessionSecurity.generateCsrfToken(), expiresAt: new Date(Date.now() + 60_000) });
  const { 'x-user-id': _id, 'x-user-email': _email, ...headers } = req.headers;
  return createContext({ req: { ...req, headers: { ...headers, authorization: `Bearer ${token}` } }, res });
}
