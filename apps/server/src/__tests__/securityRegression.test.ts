import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import crypto from 'node:crypto';
import type { Server } from 'node:http';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { db, users, organizations, organizationMembers, projects, projectMembers, targets, testPlans, testRuns, reportShares, sessions, invitations, accessRequests, runMigrations } from '@proofscale/db';
import { PasswordService, PasswordResetService, SessionSecurity } from '@proofscale/shared';
import { createContext } from '../context.js';
import { createApp } from '../app.js';
import { appRouter } from '../routers/index.js';
import { EmailService } from '../services/emailService.js';
import { consumeAuthRateLimit } from '../services/authRateLimiter.js';

describe('Phase 1 security regressions', () => {
  let server: Server;
  let url: string;
  const password = 'SecurityRegression123!';
  const ownerA = 'security_owner_a';
  const ownerB = 'security_owner_b';
  const editor = 'security_editor';
  const viewer = 'security_viewer';
  const credentials = new Map<string, { token: string; csrf: string }>();

  async function issueSession(userId: string, expiresAt = new Date(Date.now() + 60_000), revokedAt: Date | null = null) {
    const token = SessionSecurity.generateSessionToken();
    const csrf = SessionSecurity.generateCsrfToken();
    await db.insert(sessions).values({ id: crypto.randomUUID(), userId, sessionTokenHash: SessionSecurity.hashSessionToken(token), csrfToken: csrf, expiresAt, revokedAt });
    return { token, csrf };
  }
  function headers(userId = ownerA) { return { authorization: `Bearer ${credentials.get(userId)!.token}`, 'x-organization-id': userId === ownerB ? 'security_org_b' : 'security_org_a' }; }
  async function caller(userId = ownerA, extra: Record<string, string> = {}) {
    return appRouter.createCaller(await createContext({ req: { headers: { ...headers(userId), ...extra } } }));
  }

  before(async () => {
    const hash = await PasswordService.hashPassword(password);
    for (const id of [ownerA, ownerB, editor, viewer]) {
      await db.insert(users).values({ id, email: `${id}@test.invalid`, passwordHash: hash, role: 'member', onboardingStatus: 'completed', lastWorkspaceId: id === ownerB ? 'security_org_b' : 'security_org_a' });
    }
    for (const [suffix, owner] of [['a', ownerA], ['b', ownerB]]) {
      const orgId = `security_org_${suffix}`;
      const projectId = `security_project_${suffix}`;
      await db.insert(organizations).values({ id: orgId, name: `Organization ${suffix}`, slug: orgId, ownerId: owner, ownerUserId: owner });
      await db.insert(organizationMembers).values({ id: `security_member_${suffix}`, organizationId: orgId, userId: owner, userEmail: `${owner}@test.invalid`, role: 'owner', status: 'active' });
      await db.insert(projects).values({ id: projectId, organizationId: orgId, name: `Project ${suffix}` });
      await db.insert(targets).values({ id: `security_target_${suffix}`, projectId, baseUrl: 'https://example.com?secret=private', environment: 'staging', allowedHost: 'example.com', authorizationStatus: 'verified' });
      await db.insert(testPlans).values({ id: `security_plan_${suffix}`, projectId, name: `Plan ${suffix}`,
        scenariosJson: JSON.stringify([{ name: 'Health', method: 'GET', path: '/health?secret=private', headers: { Authorization: 'private-secret' }, body: 'private-secret' }]), loadProfileJson: '{}', thresholdsJson: '{}', specJson: '{"secret":"private-secret"}' });
      await db.insert(testRuns).values({ id: `security_run_${suffix}`, planId: `security_plan_${suffix}`, targetId: `security_target_${suffix}`, requestedByUserId: owner, status: 'completed', envelopeJson: '{"secret":"private-secret"}', resultJson: '{"secret":"private-secret"}' });
    }
    for (const [id, role] of [[editor, 'editor'], [viewer, 'viewer']]) {
      await db.insert(organizationMembers).values({ id: `security_member_${id}`, organizationId: 'security_org_a', userId: id, userEmail: `${id}@test.invalid`, role: 'member', status: 'active' });
      await db.insert(projectMembers).values({ id: `security_project_member_${id}`, projectId: 'security_project_a', userId: id, role: role as any, status: 'active' });
    }
    await db.insert(projects).values({ id: 'security_project_unassigned', organizationId: 'security_org_a', name: 'Unassigned project' });
    await db.insert(targets).values({ id: 'security_target_unassigned', projectId: 'security_project_unassigned', baseUrl: 'https://example.org', environment: 'staging', allowedHost: 'example.org' });
    await db.insert(invitations).values({ id: 'security_foreign_invite', organizationId: 'security_org_b', email: 'invite@test.invalid', role: 'member', invitedByUserId: ownerB, tokenHash: crypto.randomUUID(), expiresAt: new Date(Date.now() + 60_000) });
    await db.insert(accessRequests).values({ id: 'security_foreign_request', organizationId: 'security_org_b', userId: viewer, userEmail: `${viewer}@test.invalid`, status: 'pending' });
    for (const id of [ownerA, ownerB, editor, viewer]) credentials.set(id, await issueSession(id));
    await new Promise<void>(resolve => { server = createApp().listen(0, '127.0.0.1', () => { url = `http://127.0.0.1:${(server.address() as any).port}`; resolve(); }); });
  });
  after(async () => { if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });

  test('identity headers cannot authenticate or auto-create identities in production', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const context = await createContext({ req: { headers: { 'x-user-id': ownerA, 'x-user-email': `${ownerA}@test.invalid` } } });
      assert.equal(context.user, null);
      await assert.rejects(appRouter.createCaller(context).projects.list(), { code: 'UNAUTHORIZED' });
      await createContext({ req: { headers: { 'x-user-id': 'security_forged_new_user' } } });
      assert.equal((await db.select().from(users).where(eq(users.id, 'security_forged_new_user'))).length, 0);
      const actual = await createContext({ req: { headers: { ...headers(), 'x-user-id': ownerB } } });
      assert.equal(actual.user?.id, ownerA);
      const demo = await issueSession('usr_admin_01');
      assert.equal((await createContext({ req: { headers: { authorization: `Bearer ${demo.token}` } } })).user, null);
      await assert.rejects(appRouter.createCaller(context).auth.login({ email: 'lead@acme.dev', password: 'Password123!Secure' }), { code: 'UNAUTHORIZED' });
    } finally { process.env.NODE_ENV = previous; }
  });

  test('profile responses expose only public identity fields', async () => {
    const me = await (await caller()).auth.me();
    assert.deepEqual(Object.keys(me.user).sort(), ['displayName', 'email', 'id', 'lastWorkspaceId', 'onboardingStatus', 'role']);
    const response = await fetch(url + '/trpc/auth.me', { headers: headers() });
    assert.equal(response.status, 200);
    const profile = (await response.json()).result.data.user;
    assert.equal(profile.id, ownerA);
    assert.equal('passwordHash' in profile, false);
    assert.equal('failedLoginAttempts' in profile, false);
  });

  test('REST, tRPC, streams, uploads, and presence reject forged identity headers', async () => {
    for (const route of ['/trpc/projects.list', '/api/projects/security_project_a/test-plans', `/api/notifications/stream?userId=${ownerA}`]) {
      const response = await fetch(url + route, { headers: { 'x-user-id': ownerA } });
      assert.equal(response.status, 401, route);
    }
    for (const route of ['/api/uploads', '/api/presence/heartbeat']) {
      const response = await fetch(url + route, { method: 'POST', headers: { 'x-user-id': ownerA, 'content-type': 'application/json' }, body: JSON.stringify({ userId: ownerA, deviceId: 'forged' }) });
      assert.equal(response.status, 401, route);
    }
  });

  test('expired and revoked tokens cannot fall back to identity headers or cookies', async () => {
    const expired = await issueSession(ownerA, new Date(Date.now() - 1000));
    const revoked = await issueSession(ownerA, new Date(Date.now() + 60_000), new Date());
    for (const token of [expired.token, revoked.token, 'invalid']) {
      const context = await createContext({ req: { headers: { authorization: `Bearer ${token}`, 'x-user-id': ownerA, cookie: `ps_session=${credentials.get(ownerA)!.token}` } } });
      assert.equal(context.user, null);
    }
  });

  test('cookie mutations validate the actual CSRF token and bearer mutations authenticate normally', async () => {
    const session = credentials.get(ownerA)!;
    const cookie = `ps_session=${session.token}`;
    for (const token of ['', 'forged']) {
      const response = await fetch(url + '/api/presence/heartbeat', { method: 'POST', headers: { cookie, 'content-type': 'application/json', ...(token ? { 'x-csrf-token': token } : {}) }, body: '{"deviceId":"test","visible":true}' });
      assert.equal(response.status, 403);
    }
    const response = await fetch(url + '/api/presence/heartbeat', { method: 'POST', headers: { cookie, 'x-csrf-token': session.csrf, 'content-type': 'application/json' }, body: '{"deviceId":"test","visible":true}' });
    assert.equal(response.status, 200);
    const bearer = await fetch(url + '/api/presence/heartbeat', { method: 'POST', headers: { ...headers(), 'content-type': 'application/json' }, body: '{"deviceId":"test","visible":true}' });
    assert.equal(bearer.status, 200);
    const invalid = await fetch(url + '/api/presence/heartbeat', { method: 'POST', headers: { authorization: 'Bearer invalid', cookie, 'content-type': 'application/json' }, body: '{"deviceId":"test"}' });
    assert.equal(invalid.status, 401);
  });

  test('CORS allows exact configured origins and rejects unrelated deployment subdomains', async () => {
    for (const origin of ['https://evil.vercel.app', 'https://evil.onrender.com', 'https://evil.up.railway.app', 'http://localhost:9999', 'null']) {
      const response = await fetch(url + '/health', { headers: { origin } });
      assert.equal(response.headers.get('access-control-allow-origin'), null);
    }
    const allowed = await fetch(url + '/health', { headers: { origin: 'http://localhost:5173' } });
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  });

  test('authenticated REST plan creation and approval work without identity or project headers', async () => {
    const response = await fetch(url + '/api/test-plans', { method: 'POST', headers: { ...headers(), 'content-type': 'application/json' }, body: JSON.stringify({
      projectId: 'security_project_a', name: 'Authenticated plan', targetBaseUrl: 'https://example.com', environment: 'staging',
      durationSeconds: 5, virtualUsers: 1, maxRequestsPerSecond: 1, requestTimeoutMs: 1000,
      requests: [{ id: 'health', name: 'Health', method: 'GET', path: '/health', enabled: true }], thresholds: {}
    }) });
    assert.equal(response.status, 201);
    const { plan } = await response.json();
    const denied = await fetch(url + `/api/test-plans/${plan.id}/approve`, { method: 'POST', headers: headers(viewer) });
    assert.equal(denied.status, 403);
    const approved = await fetch(url + `/api/test-plans/${plan.id}/approve`, { method: 'POST', headers: headers(editor) });
    assert.equal(approved.status, 200);
    assert.equal((await approved.json()).plan.status, 'approved');
  });

  test('deleting a plan needs edit rights, confirms its runs and refuses while one is active', async () => {
    const create = async (name: string) => {
      const response = await fetch(url + '/api/test-plans', { method: 'POST', headers: { ...headers(), 'content-type': 'application/json' }, body: JSON.stringify({
        projectId: 'security_project_a', name, targetBaseUrl: 'https://example.com', environment: 'staging',
        durationSeconds: 5, virtualUsers: 1, maxRequestsPerSecond: 1, requestTimeoutMs: 1000,
        requests: [{ id: 'health', name: 'Health', method: 'GET', path: '/health', enabled: true }], thresholds: {}
      }) });
      return (await response.json()).plan.id as string;
    };
    const remove = (planId: string, userId = ownerA, withRuns = false) =>
      fetch(url + `/api/test-plans/${planId}${withRuns ? '?withRuns=true' : ''}`, { method: 'DELETE', headers: headers(userId) });

    // A plan with no runs is deleted straight away, but never by a viewer or another workspace.
    const empty = await create('Plan without runs');
    assert.equal((await remove(empty, viewer)).status, 403);
    assert.equal((await remove('security_plan_b')).status, 403);
    const gone = await remove(empty, editor);
    assert.equal(gone.status, 200);
    assert.deepEqual(await gone.json(), { deleted: true, runsDeleted: 0 });
    assert.equal((await fetch(url + `/api/test-plans/${empty}`, { headers: headers() })).status, 404);

    // A plan with runs asks first, then deletes the plan and its runs together.
    const used = await create('Plan with a run');
    await db.insert(testRuns).values({ id: `run_for_${used}`, planId: used, targetId: 'security_target_a', requestedByUserId: ownerA, status: 'completed' });
    const asks = await remove(used);
    assert.equal(asks.status, 409);
    assert.equal((await asks.json()).runCount, 1);
    assert.ok(await db.select().from(testPlans).where(eq(testPlans.id, used)).then(rows => rows.length === 1));
    const confirmed = await remove(used, ownerA, true);
    assert.deepEqual(await confirmed.json(), { deleted: true, runsDeleted: 1 });
    assert.equal((await db.select().from(testRuns).where(eq(testRuns.planId, used))).length, 0);

    // A plan whose run is still going cannot be deleted, even when runs are confirmed.
    const busy = await create('Plan with a live run');
    await db.insert(testRuns).values({ id: `run_for_${busy}`, planId: busy, targetId: 'security_target_a', requestedByUserId: ownerA, status: 'running' });
    const refused = await remove(busy, ownerA, true);
    assert.equal(refused.status, 409);
    assert.equal((await refused.json()).activeRuns, 1);
  });

  test('notification streams use the authenticated user regardless of query identities', async () => {
    const controller = new AbortController();
    const response = await fetch(url + `/api/notifications/stream?userId=${ownerB}`, { headers: headers(), signal: controller.signal });
    try {
      assert.equal(response.status, 200);
      const reader = response.body!.getReader();
      const first = await reader.read();
      const connected = new TextDecoder().decode(first.value);
      assert.ok(connected.includes(ownerA));
      assert.equal(connected.includes(ownerB), false);
      await reader.cancel();
    } finally { controller.abort(); }
  });

  test('the live run stream sends progress as it is saved, and only for projects the user can see', async () => {
    assert.equal((await fetch(url + '/api/projects/security_project_b/test-runs/stream', { headers: headers() })).status, 403);
    assert.equal((await fetch(url + '/api/projects/security_project_a/test-runs/stream')).status, 401);

    const runId = 'security_live_run';
    await db.insert(testRuns).values({ id: runId, planId: 'security_plan_a', targetId: 'security_target_a', requestedByUserId: ownerA, status: 'running' });
    const controller = new AbortController();
    const response = await fetch(url + '/api/projects/security_project_a/test-runs/stream', { headers: headers(), signal: controller.signal });
    try {
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/);
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let text = '';
      const waitFor = async (pattern: RegExp) => {
        const deadline = Date.now() + 5000;
        while (!pattern.test(text)) {
          if (Date.now() > deadline) throw new Error(`Timed out waiting for ${pattern} in ${text}`);
          const { value, done } = await reader.read();
          if (done) throw new Error('Stream ended early');
          text += decoder.decode(value, { stream: true });
        }
      };
      await waitFor(/event: ready/);
      await waitFor(new RegExp(`"id":"${runId}"`));

      const { drizzleRepositories } = await import('@proofscale/db');
      await drizzleRepositories.testRuns.update(runId, { progress: {
        totalRequests: 77, successfulRequests: 76, failedRequests: 1, elapsedSeconds: 3.5, durationSeconds: 10, currentRps: 22, p95LatencyMs: 140, measuredAt: new Date().toISOString()
      } });
      await waitFor(/"totalRequests":77/);
      assert.ok(text.includes('"p95LatencyMs":140'));
      assert.equal(text.includes('security_project_b'), false);
      await reader.cancel();
    } finally {
      controller.abort();
      await db.delete(testRuns).where(eq(testRuns.id, runId));
    }
  });

  test('tenant reads, edits, dispatch, sharing, invitations, and access review reject foreign resources', async () => {
    const api = await caller();
    const forbidden = [
      () => api.targets.getById({ id: 'security_target_b' }),
      () => api.targets.delete({ id: 'security_target_b', projectId: 'security_project_a' }),
      () => api.testPlans.getById({ id: 'security_plan_b' }),
      () => api.runs.getById({ id: 'security_run_b' }),
      () => api.runs.create({ planId: 'security_plan_b', targetId: 'security_target_b' }),
      () => api.reports.getReportByRunId({ runId: 'security_run_b' }),
      () => api.reports.createShareLink({ runId: 'security_run_b', expiresInDays: 1 }),
      () => api.invitations.revoke({ invitationId: 'security_foreign_invite' }),
      () => api.accessRequests.approve({ requestId: 'security_foreign_request', role: 'tester' }),
      () => api.accessRequests.deny({ requestId: 'security_foreign_request' }),
      () => api.invitations.revoke({ invitationId: 'security_foreign_invite', projectId: 'security_project_a' } as any),
      () => api.accessRequests.approve({ requestId: 'security_foreign_request', projectId: 'security_project_a' } as any),
      () => api.auth.selectWorkspace({ organizationId: 'security_org_b' }),
      () => api.organizations.inviteMember({ organizationId: 'security_org_b', email: 'new@test.invalid', role: 'member' })
    ];
    for (const attempt of forbidden) await assert.rejects(attempt(), (error: any) => ['FORBIDDEN', 'NOT_FOUND'].includes(error.code));
    assert.equal((await db.select().from(targets).where(eq(targets.id, 'security_target_b'))).length, 1);
    assert.equal((await db.select().from(accessRequests).where(eq(accessRequests.id, 'security_foreign_request')))[0].status, 'pending');
    const rest = await fetch(url + '/api/test-plans/security_plan_b/approve', { method: 'POST', headers: headers() });
    assert.equal(rest.status, 403);
  });

  test('project permissions cannot be borrowed from a different project header', async () => {
    const api = await caller(editor, { 'x-project-id': 'security_project_a' });
    assert.equal((await api.targets.getById({ id: 'security_target_a' })).id, 'security_target_a');
    await assert.rejects(api.targets.getById({ id: 'security_target_unassigned' }), { code: 'NOT_FOUND' });
    await assert.rejects(api.targets.delete({ id: 'security_target_unassigned', projectId: 'security_project_unassigned' }), { code: 'NOT_FOUND' });
    const listed = await api.projects.list();
    assert.deepEqual(listed.map(project => project.id), ['security_project_a']);
    const me = await api.auth.me();
    assert.deepEqual(me.projects.map(project => project.id), ['security_project_a']);
    await assert.rejects((await caller(viewer)).reports.createShareLink({ runId: 'security_run_a', expiresInDays: 1 }), { code: 'FORBIDDEN' });
    await assert.rejects(api.system.toggleKillSwitch({ enabled: true }), { code: 'FORBIDDEN' });
    await assert.rejects((await caller()).admin.revokeUserSessions({ targetUserId: ownerB }), { code: 'FORBIDDEN' });
  });

  test('report shares expose a redacted DTO and only authorized users can revoke them', async () => {
    const api = await caller();
    const share = await api.reports.createShareLink({ runId: 'security_run_a', expiresInDays: 1 });
    const publicApi = appRouter.createCaller(await createContext({ req: { headers: {} } }));
    const report = await publicApi.reports.getPublicReport({ token: share.rawToken });
    assert.equal(report.run.id, 'security_run_a');
    assert.equal(JSON.stringify(report).includes('private-secret'), false);
    assert.equal(JSON.stringify(report).includes('secret='), false);
    await assert.rejects((await caller(ownerB)).reports.revokeShareLink({ shareId: share.shareId }), { code: 'NOT_FOUND' });
    await api.reports.revokeShareLink({ shareId: share.shareId });
    await assert.rejects(publicApi.reports.getPublicReport({ token: share.rawToken }), { code: 'FORBIDDEN' });
  });

  test('reset responses never expose tokens and email/account limits are shared and atomic', async () => {
    const delivered: string[] = [];
    const original = EmailService.sendPasswordResetToken;
    EmailService.sendPasswordResetToken = async (_email, token) => { delivered.push(token); };
    try {
      const anonymous = appRouter.createCaller(await createContext({ req: { headers: {}, ip: 'reset-request-ip' } }));
      const first = await anonymous.auth.requestPasswordReset({ email: `${ownerA}@test.invalid` });
      assert.equal('mockToken' in first, false);
      assert.deepEqual(first, await anonymous.auth.requestPasswordReset({ email: 'unknown@test.invalid' }));
      await anonymous.auth.requestPasswordReset({ email: `${ownerA}@test.invalid` });
      await anonymous.auth.requestPasswordReset({ email: `${ownerA}@test.invalid` });
      await anonymous.auth.requestPasswordReset({ email: `${ownerA}@test.invalid` });
      const anotherIp = appRouter.createCaller(await createContext({ req: { headers: {}, ip: 'another-reset-ip' } }));
      await anotherIp.auth.requestPasswordReset({ email: `${ownerA}@test.invalid` });
      assert.equal(delivered.length, 3);
      const results = await Promise.all(Array.from({ length: 10 }, () => consumeAuthRateLimit('atomic-test', 'same-identifier', 3)));
      assert.equal(results.filter(Boolean).length, 3);
    } finally { EmailService.sendPasswordResetToken = original; }
  });

  test('concurrent reset redemption succeeds once, revokes sessions, and logout invalidates its session', async () => {
    let token = '';
    const original = EmailService.sendPasswordResetToken;
    EmailService.sendPasswordResetToken = async (_email, value) => { token = value; };
    const anonymous = appRouter.createCaller(await createContext({ req: { headers: {}, ip: 'reset-complete-ip' } }));
    try { await anonymous.auth.requestPasswordReset({ email: `${ownerB}@test.invalid` }); }
    finally { EmailService.sendPasswordResetToken = original; }
    assert.ok(token);
    const attempts = await Promise.allSettled([0, 1].map(() => anonymous.auth.completePasswordReset({ token, newPassword: 'ReplacementPassword123!' })));
    assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal((await createContext({ req: { headers: headers(ownerB) } })).user, null);
    const login = await anonymous.auth.login({ email: `${ownerB}@test.invalid`, password: 'ReplacementPassword123!' });
    const context = await createContext({ req: { headers: { authorization: `Bearer ${login.sessionToken}` } } });
    await appRouter.createCaller(context).auth.logout();
    assert.equal((await createContext({ req: { headers: { authorization: `Bearer ${login.sessionToken}` } } })).user, null);
  });

  test('recovery responses do not wait for email-provider latency', async () => {
    const original = EmailService.sendPasswordResetToken;
    let release = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    EmailService.sendPasswordResetToken = () => new Promise<void>(resolve => { release = resolve; });
    try {
      const anonymous = appRouter.createCaller(await createContext({ req: { headers: {}, ip: 'delayed-email-ip' } }));
      const response = await Promise.race([
        anonymous.auth.requestPasswordReset({ email: `${editor}@test.invalid` }),
        new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error('Recovery response waited for delivery.')), 5000); })
      ]);
      assert.equal(response.message, PasswordResetService.GENERIC_RESET_RESPONSE);
    } finally { release(); if (timer) clearTimeout(timer); EmailService.sendPasswordResetToken = original; }
  });

  test('production migrations do not provision or reset demo credentials', () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const memory = new Database(':memory:');
    try {
      runMigrations(memory);
      assert.equal((memory.prepare('SELECT count(*) AS count FROM users').get() as any).count, 0);
      memory.prepare("INSERT INTO users (id,email,role,onboarding_status,password_hash,created_at,updated_at) VALUES ('usr_admin_01','lead@acme.dev','admin','completed','changed',0,0)").run();
      runMigrations(memory);
      assert.equal((memory.prepare("SELECT password_hash FROM users WHERE id='usr_admin_01'").get() as any).password_hash, 'changed');
    } finally { memory.close(); process.env.NODE_ENV = previous; }
  });

  test('recovery email uses the configured sender and a fragment token without contacting a real provider', async () => {
    const previous = { key: process.env.RESEND_API_KEY, from: process.env.PASSWORD_RESET_FROM, app: process.env.VITE_APP_URL };
    const original = globalThis.fetch;
    let payload: any;
    process.env.RESEND_API_KEY = 'test-only-key';
    process.env.PASSWORD_RESET_FROM = 'Ratecap <security@verified.example>';
    process.env.VITE_APP_URL = 'https://app.example';
    globalThis.fetch = async (_url, options) => { payload = JSON.parse(String(options?.body)); return new Response('{"id":"test-only"}', { status: 200 }); };
    try {
      await EmailService.sendPasswordResetToken(`${ownerA}@test.invalid`, 'test-token');
      assert.deepEqual(payload.to, [`${ownerA}@test.invalid`]);
      assert.ok(payload.text.includes('https://app.example/signin#resetToken=test-token'));
      assert.equal(payload.from, 'Ratecap <security@verified.example>');
    } finally {
      globalThis.fetch = original;
      for (const [key, value] of Object.entries({ RESEND_API_KEY: previous.key, PASSWORD_RESET_FROM: previous.from, VITE_APP_URL: previous.app })) {
        if (value === undefined) delete process.env[key]; else process.env[key] = value;
      }
    }
  });
});
