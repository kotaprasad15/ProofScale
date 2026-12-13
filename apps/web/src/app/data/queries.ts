import type { TestPlan, TestRun } from '@proofscale/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { testExecApi } from '../../utils/api';
import { trpc } from '../../utils/trpc';
import { useRunStreamConnected } from './runStream';

import { ACTIVE_STATES } from './runUpdates';

export { ACTIVE_STATES };

/** Scored runs (from the readiness database) for the active project, newest first. */
export function useScoredRuns(projectId: string) {
  return trpc.runs.listByProject.useQuery({ projectId }, { refetchInterval: 15_000 });
}

export type ScoredRun = NonNullable<ReturnType<typeof useScoredRuns>['data']>[number];

export function useTargets(projectId: string) {
  return trpc.targets.listByProject.useQuery({ projectId });
}

export type Target = NonNullable<ReturnType<typeof useTargets>['data']>[number];

/**
 * Server-side execution runs with live progress. While the live stream is
 * open, updates arrive through it and this only re-reads occasionally as a
 * safety net; without it, polls quickly while anything is active.
 */
export function useExecRuns(projectId: string) {
  const live = useRunStreamConnected(projectId);
  const query = useQuery({
    queryKey: ['exec-runs', projectId],
    queryFn: async () => (await testExecApi.listRuns(projectId)).runs ?? [],
    refetchInterval: data => {
      if (live) return 30_000;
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
