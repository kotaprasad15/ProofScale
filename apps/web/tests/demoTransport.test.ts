import assert from 'node:assert/strict';
import test from 'node:test';
import { demoFetch, DEMO_READ_ONLY } from '../src/demo/transport';
import { demoUser, getDemoRole, setDemoRole, workspaceFetch } from '../src/demo/session';
import { mutationHeaders } from '../src/utils/session';

test('both public demo roles open a populated dashboard without an API', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Demo must never contact the API'); };
  try {
    for (const role of ['owner', 'tester'] as const) {
      setDemoRole(role);
      assert.equal(demoUser()?.id, `demo_${role}`);
      assert.deepEqual(await mutationHeaders(), {}, 'demo actions do not fetch real CSRF credentials');
      const response = await workspaceFetch('https://unavailable.invalid/trpc/auth.me,runs.listByProject?batch=1&input={}');
      const data = await response.json();
      assert.equal(data[0].result.data.orgRole, role);
      assert.equal(data[0].result.data.permissions.manageTargets, role === 'owner');
      assert.equal(data[1].result.data[0].score, 92);
      assert.equal(data[1].result.data.length, 3);
      const runs = await workspaceFetch('https://unavailable.invalid/api/projects/demo_project/test-runs');
      assert.equal((await runs.json()).runs.length, 3);
    }
  } finally { setDemoRole(null); globalThis.fetch = original; }
});

test('mutations and unknown demo reads fail closed', async () => {
  const mutation = await demoFetch('/trpc/system.toggleKillSwitch?batch=1', { method: 'POST', body: '{}' }, 'owner');
  assert.equal((await mutation.json())[0].error.message, DEMO_READ_ONLY);
  for (const path of ['/api/test-runs', '/api/uploads', '/api/unknown']) {
    assert.equal((await demoFetch(path, { method: 'POST' }, 'owner')).status, 403);
  }
  assert.equal((await demoFetch('/api/projects/real_project/secrets', {}, 'owner')).status, 403);
});

test('exiting the demo restores normal API requests', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response('{}'); };
  try {
    setDemoRole('owner'); setDemoRole(null);
    assert.equal(getDemoRole(), null);
    assert.equal(demoUser(), null);
    await workspaceFetch('https://api.example.test/trpc/auth.me');
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});
