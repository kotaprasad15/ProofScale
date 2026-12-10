import type { TestPlan, TestRun, TestRunResult } from '@proofscale/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { testExecApi } from '../utils/api';
import { trpc } from '../utils/trpc';

export const ACTIVE_STATES = ['queued', 'starting', 'running', 'cancelling'];

/** Scored runs (from the readiness database) for the active project, newest first. */
export function useScoredRuns(projectId: string) {
  return trpc.runs.listByProject.useQuery({ projectId }, { refetchInterval: 15_000 });
}

export type ScoredRun = NonNullable<ReturnType<typeof useScoredRuns>['data']>[number];

export function useTargets(projectId: string) {
  return trpc.targets.listByProject.useQuery({ projectId });
}

export type Target = NonNullable<ReturnType<typeof useTargets>['data']>[number];

/** Server-side execution runs with live progress. Polls quickly while anything is active. */
export function useExecRuns(projectId: string) {
  const query = useQuery({
    queryKey: ['exec-runs', projectId],
    queryFn: async () => (await testExecApi.listRuns(projectId)).runs ?? [],
    refetchInterval: data => {
      const runs = (data.state.data as TestRun[] | undefined) ?? [];
      return runs.some(run => ACTIVE_STATES.includes(run.status)) ? 1500 : 8000;
    },
  });
  return query;
}

export function usePlans(projectId: string) {
  return useQuery({
    queryKey: ['exec-plans', projectId],
    queryFn: async () => ((await testExecApi.listPlans(projectId)).plans ?? []).filter(plan => plan.status !== 'archived'),
  });
}

export function useRefreshExec(projectId: string) {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ['exec-runs', projectId] });
    void client.invalidateQueries({ queryKey: ['exec-plans', projectId] });
  };
}

export type ExecPlan = TestPlan;

/** Latest completed, scored run per target. */
export function useLatestByTarget(runs: ScoredRun[] | undefined) {
  return useMemo(() => {
    const map = new Map<string, ScoredRun>();
    for (const run of runs ?? []) if (run.status === 'completed' && !map.has(run.targetId)) map.set(run.targetId, run);
    return map;
  }, [runs]);
}

export interface TelemetryPoint {
  t: number;
  rps: number;
  p95: number | null;
  errorPct: number;
}

/** Buckets recorded samples into a time series: requests per second, p95 latency and error %. */
export function telemetryFromResult(result: TestRunResult | null | undefined, buckets = 30): TelemetryPoint[] {
  if (!result?.samples?.length) return [];
  const start = Date.parse(result.startedAt);
  const duration = Math.max(1, result.durationSeconds);
  const step = Math.max(1, Math.ceil(duration / buckets));
  const grouped = new Map<number, { latencies: number[]; errors: number }>();
  for (const sample of result.samples) {
    const offset = (Date.parse(sample.timestamp) - start) / 1000;
    if (!Number.isFinite(offset) || !Number.isFinite(sample.latencyMs)) continue;
    const t = Math.max(0, Math.floor(offset / step) * step);
    const bucket = grouped.get(t) ?? { latencies: [], errors: 0 };
    bucket.latencies.push(sample.latencyMs);
    if (!sample.ok) bucket.errors += 1;
    grouped.set(t, bucket);
  }
  return [...grouped]
    .sort(([a], [b]) => a - b)
    .map(([t, bucket]) => {
      const sorted = bucket.latencies.sort((a, b) => a - b);
      const width = Math.max(1, Math.min(step, duration - t));
      return {
        t,
        rps: sorted.length / width,
        p95: sorted.length ? sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)] : null,
        errorPct: sorted.length ? (bucket.errors / sorted.length) * 100 : 0,
      };
    });
}

/** Error classes recorded by the worker, most frequent first. */
export function errorClasses(result: TestRunResult | null | undefined) {
  const counts = new Map<string, number>();
  for (const sample of result?.samples ?? []) {
    if (sample.ok) continue;
    const key = sample.errorType ?? (sample.status ? `http_${sample.status}` : 'unknown');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

export function errorClassLabel(key: string) {
  const labels: Record<string, string> = {
    timeout: 'Timed out',
    dns_failure: 'DNS lookup failed',
    connection_failure: 'Connection failed',
    aborted: 'Aborted',
    http_error: 'HTTP error status',
    invalid_target: 'Invalid target',
    rate_limit_rejection: 'Rate limited by target',
    unknown: 'Unknown error',
  };
  if (labels[key]) return labels[key];
  if (key.startsWith('http_')) return `HTTP ${key.slice(5)}`;
  return key;
}
