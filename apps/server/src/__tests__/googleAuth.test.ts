import assert from "node:assert";
import { test, describe, before, after } from "node:test";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { db, users } from "@proofscale/db";
import { eq } from "drizzle-orm";
import { appRouter } from "../routers/index.js";
import { createContext } from "../context.js";
import {
  createGoogleAuthRouter,
  googleConfig,
  identityFromIdToken,
  openFlow,
  sealFlow,
  type GoogleConfig
} from "../services/googleAuth.js";

const config: GoogleConfig = {
  clientId: "client-123.apps.googleusercontent.com",
  clientSecret: "test-secret",
  redirectUri: "http://api.test/auth/google/callback",
  appUrl: "http://localhost:3000"
};

function idToken(claims: Record<string, unknown>) {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "RS256" })}.${part(claims)}.signature`;
}

const goodClaims = (nonce: string, email: string) => ({
  iss: "https://accounts.google.com",
  aud: config.clientId,
  exp: Math.floor(Date.now() / 1000) + 300,
  nonce,
  email,
  email_verified: true,
  name: "Grace Hopper"
});

describe("Google sign-in: configuration and token checks", () => {
  test("is off until client id, secret, API address and website address are all set", () => {
    assert.strictEqual(googleConfig({}), null);
    assert.strictEqual(googleConfig({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b", VITE_APP_URL: "https://app.test" }), null);
    const ready = googleConfig({
      GOOGLE_CLIENT_ID: "a",
      GOOGLE_CLIENT_SECRET: "b",
      RENDER_EXTERNAL_URL: "https://api.test/",
      VITE_APP_URL: "https://app.test/signin"
    });
    assert.deepStrictEqual(ready, { clientId: "a", clientSecret: "b", redirectUri: "https://api.test/auth/google/callback", appUrl: "https://app.test" });
  });

  test("the flow cookie rejects tampering and expiry", () => {
    const flow = { state: "s", nonce: "n", verifier: "v", mode: "signin" as const, exp: Date.now() + 60_000 };
    const sealed = sealFlow(flow, config);
    assert.deepStrictEqual(openFlow(sealed, config), flow);
    const [body, mac] = sealed.split(".");
    const forged = Buffer.from(JSON.stringify({ ...flow, state: "attacker" })).toString("base64url");
    assert.strictEqual(openFlow(`${forged}.${mac}`, config), null);
    assert.strictEqual(openFlow(`${body}.${mac}`, { ...config, clientSecret: "other" }), null);
    assert.strictEqual(openFlow(sealed, config, Date.now() + 120_000), null);
  });

  test("accepts a valid ID token and lowercases the email", () => {
    const identity = identityFromIdToken(idToken(goodClaims("n1", "Grace@Example.COM")), config, "n1");
    assert.deepStrictEqual(identity, { email: "grace@example.com", name: "Grace Hopper" });
  });

  test("rejects the wrong issuer, audience, nonce, an expired token or an unverified email", () => {
    const base = goodClaims("n1", "grace@example.com");
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ ...base, iss: "https://evil.test" }, "wrong_issuer"],
      [{ ...base, aud: "someone-else" }, "wrong_audience"],
      [{ ...base, nonce: "other" }, "wrong_nonce"],
      [{ ...base, exp: Math.floor(Date.now() / 1000) - 10 }, "expired_token"],
      [{ ...base, email_verified: false }, "email_not_verified"]
    ];
    for (const [claims, reason] of cases) {
      assert.throws(() => identityFromIdToken(idToken(claims), config, "n1"), new RegExp(reason));
    }
  });
});

describe("Google sign-in: full browser flow", () => {
  let server: Server;
  let base = "";
  let tokenResponse: (body: URLSearchParams) => Response;
  const saved = { ...process.env };
  const caller = appRouter.createCaller(async () => createContext({ req: {} as any }));

  before(async () => {
    process.env.GOOGLE_CLIENT_ID = config.clientId;
    process.env.GOOGLE_CLIENT_SECRET = config.clientSecret;
    process.env.GOOGLE_REDIRECT_URI = config.redirectUri;
    process.env.VITE_APP_URL = config.appUrl;
    const fakeFetch = (async (_url: any, init: any) => tokenResponse(new URLSearchParams(String(init.body)))) as typeof fetch;
    const app = express();
    app.use(createGoogleAuthRouter(fakeFetch));
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(() => {
    server.close();
    process.env = saved;
  });

  async function start(mode = "signup") {
    const res = await fetch(`${base}/auth/google/start?mode=${mode}`, { redirect: "manual" });
    assert.strictEqual(res.status, 302);
    const google = new URL(res.headers.get("location")!);
    assert.strictEqual(google.origin + google.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.strictEqual(google.searchParams.get("client_id"), config.clientId);
    assert.strictEqual(google.searchParams.get("code_challenge_method"), "S256");
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    return { cookie, state: google.searchParams.get("state")!, nonce: google.searchParams.get("nonce")! };
  }

  async function callback(cookie: string, query: string) {
    const res = await fetch(`${base}/auth/google/callback?${query}`, { headers: { cookie }, redirect: "manual" });
    assert.strictEqual(res.status, 303);
    const back = new URL(res.headers.get("location")!);
    return { back, fragment: new URLSearchParams(back.hash.slice(1)) };
  }

  test("a new Google user gets an account and a session the website can redeem once", async () => {
    const email = `google_${Date.now()}@example.com`;
    const { cookie, state, nonce } = await start("signup");
    tokenResponse = body => {
      assert.strictEqual(body.get("code"), "auth-code");
      assert.strictEqual(body.get("client_secret"), config.clientSecret);
      assert.ok(body.get("code_verifier"));
      return Response.json({ id_token: idToken(goodClaims(nonce, email)) });
    };
    const { back, fragment } = await callback(cookie, `state=${state}&code=auth-code`);
    assert.strictEqual(back.origin + back.pathname, "http://localhost:3000/signup");
    const code = fragment.get("googleCode")!;
    assert.ok(code);

    const session = await caller.auth.googleExchange({ code });
    assert.strictEqual(session.user.email, email);
    assert.strictEqual(session.user.onboardingStatus, "required");
    assert.ok(session.sessionToken && session.csrfToken);
    const [row] = await db.select().from(users).where(eq(users.email, email));
    assert.strictEqual(row.passwordHash, null);

    await assert.rejects(() => caller.auth.googleExchange({ code }), /expired/);
  });

  test("an existing account with the same verified email signs in without a duplicate", async () => {
    const email = `linked_${Date.now()}@example.com`;
    await caller.auth.signup({ email, password: "Password123!Secure", confirmPassword: "Password123!Secure", displayName: "Existing" });
    const { cookie, state, nonce } = await start("signin");
    tokenResponse = () => Response.json({ id_token: idToken(goodClaims(nonce, email)) });
    const { fragment } = await callback(cookie, `state=${state}&code=c`);
    const session = await caller.auth.googleExchange({ code: fragment.get("googleCode")! });
    const rows = await db.select().from(users).where(eq(users.email, email));
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(session.user.id, rows[0].id);
    assert.strictEqual(session.user.displayName, "Existing");
  });

  test("a mismatched state, a missing cookie or a cancelled consent never signs anyone in", async () => {
    const { cookie, nonce } = await start();
    tokenResponse = () => Response.json({ id_token: idToken(goodClaims(nonce, "x@example.com")) });
    assert.strictEqual((await callback(cookie, "state=forged&code=c")).fragment.get("googleError"), "expired");
    assert.strictEqual((await callback("", "state=any&code=c")).fragment.get("googleError"), "expired");
    const again = await start();
    assert.strictEqual((await callback(again.cookie, `state=${again.state}&error=access_denied`)).fragment.get("googleError"), "cancelled");
  });

  test("an unverified Google email or a failed token exchange is refused", async () => {
    const first = await start();
    tokenResponse = () => Response.json({ id_token: idToken({ ...goodClaims(first.nonce, "u@example.com"), email_verified: false }) });
    assert.strictEqual((await callback(first.cookie, `state=${first.state}&code=c`)).fragment.get("googleError"), "email_not_verified");
    const second = await start();
    tokenResponse = () => new Response("bad", { status: 400 });
    assert.strictEqual((await callback(second.cookie, `state=${second.state}&code=c`)).fragment.get("googleError"), "failed");
  });

  test("the sign-in page only offers Google when it is configured", async () => {
    assert.deepStrictEqual(await caller.auth.googleAvailable(), { available: true });
    delete process.env.GOOGLE_CLIENT_SECRET;
    assert.deepStrictEqual(await caller.auth.googleAvailable(), { available: false });
    process.env.GOOGLE_CLIENT_SECRET = config.clientSecret;
  });
});
