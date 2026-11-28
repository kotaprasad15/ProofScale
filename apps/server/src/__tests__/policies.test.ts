import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { appRouter } from '../routers/index.js';
import { db, testRuns } from '@proofscale/db';
import { createFixtureContext } from './helpers/auth.js';

async function tester() {
  return appRouter.createCaller(await createFixtureContext({ req: { headers: {
    'x-user-id': 'usr_tester_01', 'x-organization-id': 'org_default_01'
  } } }));
}

describe('Policies & Baselines Routers', () => {
  it('should enforce authorization on createDraft', async () => {
    await assert.rejects((await tester()).policies.createDraft({
      projectId: 'proj_demo_01', testPlanId: 'plan_smoke_01', name: 'Test Draft', minimumScore: 90
    }), { code: 'FORBIDDEN' });
  });
  it('should enforce authorization on promote baseline', async () => {
    await db.insert(testRuns).values({ id: 'policy_permission_run', planId: 'plan_smoke_01', targetId: 'target_fixture_01',
      requestedByUserId: 'usr_admin_01', status: 'completed' });
    await assert.rejects((await tester()).baselines.promote({ runId: 'policy_permission_run' }), { code: 'FORBIDDEN' });
  });
});
