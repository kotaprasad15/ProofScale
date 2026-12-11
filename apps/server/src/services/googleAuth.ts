import crypto from "node:crypto";
import express from "express";
import { SessionSecurity, SecurityLogger } from "@proofscale/shared";
import { db, users, sessions } from "@proofscale/db";
import { eq } from "drizzle-orm";
import { parseCookies } from "../middleware/securityMiddleware.js";

/**
 * "Continue with Google" (OpenID Connect authorization code flow with PKCE).
 *
 * 1. GET /auth/google/start: sets a short-lived signed cookie holding state,
 *    nonce and the PKCE verifier, then redirects to Google.
 * 2. GET /auth/google/callback: checks state, exchanges the code with the client
 *    secret, validates the ID token, finds or creates the user and opens a
 *    session exactly as password sign-in does.
 * 3. The browser returns to the website with a one-time code in the URL
 *    fragment; the website trades it for the session through
 *    auth.googleExchange, so the session token never appears in a URL.
 */

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const FLOW_COOKIE = "ps_google_flow";
const FLOW_TTL_MS = 10 * 60 * 1000;
const HANDOFF_TTL_MS = 2 * 60 * 1000;
const RESERVED_USER_IDS = new Set(["usr_admin_01", "usr_tester_01"]);

export type GoogleConfig = { clientId: string; clientSecret: string; redirectUri: string; appUrl: string };

export function googleConfig(env: NodeJS.ProcessEnv = process.env): GoogleConfig | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  const apiUrl = (env.PUBLIC_API_URL || env.RENDER_EXTERNAL_URL || "").trim().replace(/\/$/, "");
  const redirectUri = env.GOOGLE_REDIRECT_URI?.trim() || (apiUrl ? `${apiUrl}/auth/google/callback` : "");
  const appUrl = appOrigin(env);
  if (!clientId || !clientSecret || !redirectUri || !appUrl) return null;
  return { clientId, clientSecret, redirectUri, appUrl };
}

function appOrigin(env: NodeJS.ProcessEnv): string {
  try {
    return env.VITE_APP_URL ? new URL(env.VITE_APP_URL).origin : "";
  } catch {
    return "";
  }
}

const base64url = (input: Buffer | string) => Buffer.from(input).toString("base64url");
const random = () => base64url(crypto.randomBytes(32));

function flowKey(config: GoogleConfig) {
  return crypto.createHash("sha256").update(`ratecap-google-flow:${config.clientSecret}`).digest();
}

type FlowState = { state: string; nonce: string; verifier: string; mode: "signin" | "signup"; exp: number };

export function sealFlow(flow: FlowState, config: GoogleConfig): string {
  const body = base64url(JSON.stringify(flow));
  const mac = base64url(crypto.createHmac("sha256", flowKey(config)).update(body).digest());
  return `${body}.${mac}`;
}

export function openFlow(sealed: string | undefined, config: GoogleConfig, now = Date.now()): FlowState | null {
  if (!sealed) return null;
  const [body, mac] = sealed.split(".");
  if (!body || !mac) return null;
  const expected = crypto.createHmac("sha256", flowKey(config)).update(body).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const flow = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as FlowState;
    return typeof flow.exp === "number" && flow.exp > now ? flow : null;
  } catch {
    return null;
  }
}

export function authorizationUrl(config: GoogleConfig, flow: FlowState): string {
  const url = new URL(GOOGLE_AUTH_URL);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: base64url(crypto.createHash("sha256").update(flow.verifier).digest()),
    code_challenge_method: "S256",
    prompt: "select_account"
  }).toString();
  return url.toString();
}

export type GoogleIdentity = { email: string; name: string };

/**
 * The ID token comes straight from Google's token endpoint over TLS in
 * exchange for our client secret, so OpenID Connect Core 3.1.3.7 lets the
 * client rely on TLS instead of checking the signature. The claims are still
 * checked: issuer, audience, expiry, nonce and a verified email.
 */
export function identityFromIdToken(idToken: string, config: GoogleConfig, nonce: string, now = Date.now()): GoogleIdentity {
  const payload = idToken.split(".")[1];
  if (!payload) throw new Error("malformed_token");
  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new Error("malformed_token");
  }
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!GOOGLE_ISSUERS.has(String(claims.iss))) throw new Error("wrong_issuer");
  if (!audience.includes(config.clientId)) throw new Error("wrong_audience");
  if (typeof claims.exp !== "number" || claims.exp * 1000 < now) throw new Error("expired_token");
  if (claims.nonce !== nonce) throw new Error("wrong_nonce");
  if (claims.email_verified !== true && claims.email_verified !== "true") throw new Error("email_not_verified");
  if (typeof claims.email !== "string" || !claims.email.includes("@")) throw new Error("no_email");
  const email = claims.email.trim().toLowerCase();
  const name = typeof claims.name === "string" && claims.name.trim() ? claims.name.trim().slice(0, 120) : email.split("@")[0];
  return { email, name };
}

export async function exchangeCode(config: GoogleConfig, code: string, verifier: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const response = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier
    }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new Error("token_exchange_failed");
  const body = (await response.json()) as { id_token?: unknown };
  if (typeof body.id_token !== "string") throw new Error("token_exchange_failed");
  return body.id_token;
}

type SessionResult = {
  success: true;
  sessionToken: string;
  csrfToken: string;
  user: { id: string; email: string; displayName: string | null; role: string; onboardingStatus: string; lastWorkspaceId: string | null };
};

/** Signs in the account with this verified email, creating it on first use. */
export async function signInWithGoogleIdentity(identity: GoogleIdentity, ip: string, userAgent: string): Promise<SessionResult> {
  let [user] = await db.select().from(users).where(eq(users.email, identity.email));
  if (user && RESERVED_USER_IDS.has(user.id)) throw new Error("account_unavailable");
  if (!user) {
    const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
    // No password: the account signs in with Google until the owner sets one through a reset link.
    await db.insert(users).values({
      id: userId,
      email: identity.email,
      displayName: identity.name,
      role: "member",
      onboardingStatus: "required",
      passwordHash: null,
      failedLoginAttempts: 0,
      lockedUntil: null
    });
    [user] = await db.select().from(users).where(eq(users.id, userId));
  }

  const sessionToken = SessionSecurity.generateSessionToken();
  const csrfToken = SessionSecurity.generateCsrfToken();
  await db.insert(sessions).values({
    id: `sess_${crypto.randomUUID().slice(0, 8)}`,
    userId: user.id,
    sessionTokenHash: SessionSecurity.hashSessionToken(sessionToken),
    csrfToken,
    ipAddress: ip,
    userAgent,
    expiresAt: new Date(Date.now() + SessionSecurity.SESSION_DURATION_MS),
    createdAt: new Date(),
    lastActiveAt: new Date()
  });
  SecurityLogger.log({ eventType: "auth.login_success", userId: user.id, ipAddress: ip, message: "Signed in with Google; new session issued" });

  return {
    success: true,
    sessionToken,
    csrfToken,
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      onboardingStatus: user.onboardingStatus,
      lastWorkspaceId: user.lastWorkspaceId
    }
  };
}

/**
 * One-time codes that carry a finished Google sign-in back to the website.
 * Held in memory for two minutes and usable once. With more than one API
 * instance, move these to the database.
 */
const handoffs = new Map<string, { result: SessionResult; exp: number }>();

export function createHandoff(result: SessionResult, now = Date.now()): string {
  for (const [key, entry] of handoffs) if (entry.exp <= now) handoffs.delete(key);
  const code = random();
  handoffs.set(code, { result, exp: now + HANDOFF_TTL_MS });
  return code;
}

export function redeemHandoff(code: string, now = Date.now()): SessionResult | null {
  const entry = handoffs.get(code);
  handoffs.delete(code);
  return entry && entry.exp > now ? entry.result : null;
}

const KNOWN_ERRORS = new Set(["unavailable", "cancelled", "expired", "email_not_verified", "account_unavailable", "failed"]);

export function createGoogleAuthRouter(fetchImpl: typeof fetch = fetch) {
  const router = express.Router();
  const cookiePath = "/auth/google";
  const secure = process.env.NODE_ENV === "production";

  const backToApp = (res: express.Response, config: GoogleConfig | null, fragment: Record<string, string>, mode = "signin") => {
    res.clearCookie(FLOW_COOKIE, { path: cookiePath });
    const target = new URL(mode === "signup" ? "/signup" : "/signin", config?.appUrl || appOrigin(process.env) || "http://localhost:5173");
    target.hash = new URLSearchParams(fragment).toString();
    res.setHeader("Cache-Control", "no-store");
    res.redirect(303, target.toString());
  };
  const fail = (res: express.Response, config: GoogleConfig | null, reason: string, mode?: string) =>
    backToApp(res, config, { googleError: KNOWN_ERRORS.has(reason) ? reason : "failed" }, mode);

  router.get("/auth/google/start", (req, res) => {
    const config = googleConfig();
    const mode = req.query.mode === "signup" ? "signup" : "signin";
    if (!config) return fail(res, null, "unavailable", mode);
    const flow: FlowState = { state: random(), nonce: random(), verifier: random(), mode, exp: Date.now() + FLOW_TTL_MS };
    res.cookie(FLOW_COOKIE, sealFlow(flow, config), { httpOnly: true, secure, sameSite: "lax", path: cookiePath, maxAge: FLOW_TTL_MS });
    res.setHeader("Cache-Control", "no-store");
    res.redirect(302, authorizationUrl(config, flow));
  });

  router.get("/auth/google/callback", async (req, res) => {
    const config = googleConfig();
    if (!config) return fail(res, null, "unavailable");
    const flow = openFlow(parseCookies(req.headers.cookie)[FLOW_COOKIE], config);
    if (!flow) return fail(res, config, "expired");
    if (typeof req.query.state !== "string" || req.query.state !== flow.state) return fail(res, config, "expired", flow.mode);
    if (req.query.error) return fail(res, config, "cancelled", flow.mode);
    if (typeof req.query.code !== "string" || !req.query.code) return fail(res, config, "failed", flow.mode);

    const ip = req.ip || "unknown_ip";
    try {
      const idToken = await exchangeCode(config, req.query.code, flow.verifier, fetchImpl);
      const identity = identityFromIdToken(idToken, config, flow.nonce);
      const result = await signInWithGoogleIdentity(identity, ip, String(req.headers["user-agent"] || "unknown"));
      return backToApp(res, config, { googleCode: createHandoff(result) }, flow.mode);
    } catch (error: any) {
      const reason = String(error?.message || "failed");
      SecurityLogger.log({ eventType: "auth.login_failed", ipAddress: ip, message: `Google sign-in rejected: ${reason}` });
      return fail(res, config, reason, flow.mode);
    }
  });

  return router;
}
