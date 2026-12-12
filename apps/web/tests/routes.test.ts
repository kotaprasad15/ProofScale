import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalPath, parseRoute } from '../src/lib/routes';

test('pages that moved redirect to their new homes', () => {
  assert.equal(canonicalPath('/history'), '/reports?view=trends');
  assert.equal(canonicalPath('/schedules'), '/plans?view=schedules');
  assert.equal(canonicalPath('/organization'), '/settings?section=team');
  assert.equal(canonicalPath('/projects'), '/dashboard');
});

test('redirects keep query strings and fragments, and never override a chosen view', () => {
  assert.equal(canonicalPath('/history?target=t1#chart'), '/reports?target=t1&view=trends#chart');
  assert.equal(canonicalPath('/history?view=compare'), '/reports?view=compare');
  assert.equal(canonicalPath('/organization?section=safety'), '/settings?section=safety');
});

test('retired /dashboard-v2 links resolve to the standard routes', () => {
  assert.equal(canonicalPath('/dashboard-v2'), '/dashboard');
  assert.equal(canonicalPath('/dashboard-v2/'), '/dashboard');
  assert.equal(canonicalPath('/dashboard-v2/reports?runId=run_1#findings'), '/reports?runId=run_1#findings');
  assert.equal(canonicalPath('/dashboard-v2/history'), '/reports?view=trends');
  assert.equal(canonicalPath('/dashboard-v2/?planId=a'), '/dashboard?planId=a');
});

test('editing a plan opens the test builder', () => {
  assert.equal(canonicalPath('/plans?planId=plan_9'), '/plans/new?planId=plan_9');
  assert.equal(canonicalPath('/plans?view=schedules'), '/plans?view=schedules');
});

test('current, public and external addresses stay unchanged', () => {
  for (const path of [
    '/',
    '/dashboard',
    '/reports?runId=a',
    '/plans/new',
    '/signin',
    '/signup',
    '/docs#score',
    '/faq',
    '/privacy',
    '/share/abc',
    'https://example.test/reports',
    '//example.test/reports',
    '/dashboard-v20/reports',
  ]) {
    assert.equal(canonicalPath(path), path);
  }
  assert.equal(canonicalPath('/reports/'), '/reports');
});

test('public pages parse to their own routes', () => {
  assert.deepEqual(parseRoute('/'), { kind: 'home' });
  assert.deepEqual(parseRoute('/home'), { kind: 'home' });
  assert.deepEqual(parseRoute('/signin'), { kind: 'signin' });
  assert.deepEqual(parseRoute('/signup/'), { kind: 'signup' });
  assert.deepEqual(parseRoute('/docs'), { kind: 'docs' });
  assert.deepEqual(parseRoute('/faq'), { kind: 'faq' });
  assert.deepEqual(parseRoute('/privacy'), { kind: 'privacy' });
  assert.deepEqual(parseRoute('/share/tok%20en'), { kind: 'share', token: 'tok en' });
});

test('workspace pages carry their query parameters', () => {
  assert.deepEqual(parseRoute('/reports', '?runId=r1&view=compare'), { kind: 'app', tab: 'reports', page: 'index', params: { runId: 'r1', view: 'compare' } });
  assert.deepEqual(parseRoute('/plans/new', '?planId=p1'), { kind: 'app', tab: 'plans', page: 'new', params: { planId: 'p1' } });
  assert.deepEqual(parseRoute('/dashboard'), { kind: 'app', tab: 'overview', page: 'index', params: {} });
  assert.deepEqual(parseRoute('/settings', '?section=safety'), { kind: 'app', tab: 'settings', page: 'index', params: { section: 'safety' } });
});

test('unknown addresses are not found', () => {
  assert.deepEqual(parseRoute('/not-a-page'), { kind: 'notfound' });
  assert.deepEqual(parseRoute('/reports/extra'), { kind: 'notfound' });
  assert.deepEqual(parseRoute('/share/'), { kind: 'notfound' });
  assert.deepEqual(parseRoute('/share/a/b'), { kind: 'notfound' });
  assert.deepEqual(parseRoute('/share/%E0%A4%A'), { kind: 'notfound' });
});
