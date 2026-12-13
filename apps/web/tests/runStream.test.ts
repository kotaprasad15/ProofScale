import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import type { TestRun } from '@proofscale/shared';
import { applyRunUpdate, parseEventStream, type RunUpdate } from '../src/app/data/runUpdates';

test('the stream reader splits complete events and keeps a partial one for later', () => {
  const first = parseEventStream('retry: 3000\nevent: ready\ndata: {"mode":"listen"}\n\n: keepalive\n\nevent: run\ndata: {"id":"r1"');
  assert.deepEqual(first.events, [{ event: 'ready', data: '{"mode":"listen"}' }]);
  const second = parseEventStream(`${first.rest}}\r\n\r\n`);
  assert.deepEqual(second.events, [{ event: 'run', data: '{"id":"r1"}' }]);
  assert.equal(second.rest, '');
});

const run = (over: Partial<TestRun> = {}) => ({
  id: 'run_1', projectId: 'proj_1', testPlanId: 'plan_1', status: 'running', progress: null, result: null, envelope: null,
  ...over,
}) as TestRun;

const update = (over: Partial<RunUpdate> = {}): RunUpdate => ({
  id: 'run_1', projectId: 'proj_1', testPlanId: 'plan_1', status: 'running', startedAt: null, finishedAt: null, failureReason: null,
  progress: { totalRequests: 40, successfulRequests: 39, failedRequests: 1, elapsedSeconds: 2.5, durationSeconds: 10, currentRps: 16, p95LatencyMs: 120 },
  ...over,
});

test('a live update lands in the run list and the open report without a refetch', async () => {
  const client = new QueryClient();
  client.setQueryData(['exec-runs', 'proj_1'], [run(), run({ id: 'run_2', status: 'completed' })]);
  client.setQueryData(['exec-run', 'run_1'], { runId: 'run_1', status: 'running' });
  applyRunUpdate(client, 'proj_1', update());
  const [first, second] = client.getQueryData<TestRun[]>(['exec-runs', 'proj_1'])!;
  assert.equal(first.progress?.totalRequests, 40);
  assert.equal(first.progress?.p95LatencyMs, 120);
  assert.equal(second.status, 'completed', 'other runs are left alone');
  assert.equal(client.getQueryState(['exec-runs', 'proj_1'])?.isInvalidated, false, 'a known, still-running run needs no refetch');
  assert.equal(client.getQueryData<{ progress?: { elapsedSeconds: number } }>(['exec-run', 'run_1'])?.progress?.elapsedSeconds, 2.5);
});

test('a run that finishes, or one the page has not seen, triggers a full reload', () => {
  const client = new QueryClient();
  client.setQueryData(['exec-runs', 'proj_1'], [run()]);
  applyRunUpdate(client, 'proj_1', update({ status: 'completed' }));
  assert.equal(client.getQueryState(['exec-runs', 'proj_1'])?.isInvalidated, true);

  const fresh = new QueryClient();
  fresh.setQueryData(['exec-runs', 'proj_1'], [run({ id: 'other' })]);
  applyRunUpdate(fresh, 'proj_1', update({ id: 'brand_new', status: 'queued' }));
  assert.equal(fresh.getQueryState(['exec-runs', 'proj_1'])?.isInvalidated, true);
});
