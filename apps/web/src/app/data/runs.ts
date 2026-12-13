import type { TestRun } from '@proofscale/shared';
import { useEffect, useMemo, useRef } from 'react';
import { trpc } from '../../utils/trpc';
import { ACTIVE_STATES, useExecRuns, useScoredRuns, type ScoredRun } from './queries';

/**
 * One run as the dashboard shows it.
 *
 * A run lives in two places on the server: the execution record (REST, live
 * status and progress) and the readiness record (tRPC, score and summary).
 * They share an id. Pages used to poll each one on its own and join them by
 * hand, so a run could read "completed" for up to 15 seconds before its score
 * showed up. This joins them once, in one place.
 *
 * Rules:
 * - Status comes from the execution record when there is one, because it is
 *   pushed over the live run stream (polled every 1.5 s if it drops). The readiness record's status
 *   is only used for runs the execution list does not hold (older or legacy
 *   runs).
 * - Score, label and summary come only from the readiness record.
 */
export interface ProjectRun {
  id: string;
  status: string;
  name: string;
  targetBaseUrl: string;
  targetId: string | null;
  environment: string | null;
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  score: number | null;
  readinessLabel: string | null;
  /** Live execution record, present for server-side runs in the latest 50. */
  exec?: TestRun;
  /** Readiness record, present once the run is stored in the readiness database. */
  scored?: ScoredRun;
}

const isActive = (status: string | undefined) => !!status && ACTIVE_STATES.includes(status);

function timeOf(run: ProjectRun) {
  return Date.parse(run.startedAt ?? run.requestedAt) || 0;
}

export function mergeRuns(execRuns: TestRun[], scoredRuns: ScoredRun[]): ProjectRun[] {
  const scoredById = new Map(scoredRuns.map(run => [run.id, run]));
  const seen = new Set<string>();
  const merged: ProjectRun[] = [];

  for (const exec of execRuns) {
    const scored = scoredById.get(exec.id);
    seen.add(exec.id);
    merged.push({
      id: exec.id,
      status: exec.status,
      name: exec.envelope?.name ?? scored?.planName ?? 'Test run',
      targetBaseUrl: exec.targetBaseUrl,
      targetId: scored?.targetId ?? null,
      environment: exec.environment ?? null,
      requestedAt: exec.requestedAt,
      startedAt: exec.startedAt ?? null,
      finishedAt: exec.finishedAt ?? null,
      score: scored?.score ?? null,
      readinessLabel: scored?.readinessLabel ?? null,
      exec,
      scored,
    });
  }

  for (const scored of scoredRuns) {
    if (seen.has(scored.id)) continue;
    const created = String(scored.createdAt ?? '');
    merged.push({
      id: scored.id,
      status: scored.status,
      name: scored.planName ?? 'Test run',
      targetBaseUrl: scored.targetBaseUrl,
      targetId: scored.targetId,
      environment: scored.targetEnvironment ?? null,
      requestedAt: created,
      startedAt: scored.startedAt ? String(scored.startedAt) : null,
      finishedAt: scored.finishedAt ? String(scored.finishedAt) : null,
      score: scored.score ?? null,
      readinessLabel: scored.readinessLabel ?? null,
      scored,
    });
  }

  return merged.sort((a, b) => timeOf(b) - timeOf(a));
}

/**
 * When a live run finishes, fetch the readiness list straight away instead of
 * waiting for its 15 s poll, so status and score change together.
 */
function useRefetchScoresOnFinish(projectId: string, execRuns: TestRun[] | undefined) {
  const utils = trpc.useUtils();
  const previous = useRef(new Map<string, string>());
  useEffect(() => {
    if (!execRuns) return;
    let finished = false;
    const next = new Map<string, string>();
    for (const run of execRuns) {
      const before = previous.current.get(run.id);
      if (before && isActive(before) && !isActive(run.status)) finished = true;
      next.set(run.id, run.status);
    }
    previous.current = next;
    if (finished) void utils.runs.listByProject.invalidate({ projectId });
  }, [execRuns, projectId, utils]);
}

/** Every run in the project, live status and score joined by id, newest first. */
export function useProjectRuns(projectId: string) {
  const exec = useExecRuns(projectId);
  const scored = useScoredRuns(projectId);
  useRefetchScoresOnFinish(projectId, exec.data);

  const runs = useMemo(() => mergeRuns(exec.data ?? [], scored.data ?? []), [exec.data, scored.data]);
  const byId = useMemo(() => new Map(runs.map(run => [run.id, run])), [runs]);
  const active = useMemo(() => runs.filter(run => isActive(run.status)), [runs]);

  return {
    runs,
    byId,
    active,
    /** Runs with a live execution record (what the Runs page lists). */
    execRuns: useMemo(() => runs.filter((run): run is ProjectRun & { exec: TestRun } => !!run.exec), [runs]),
    isLoading: exec.isLoading,
    isSuccess: exec.isSuccess,
    execError: exec.error,
    scoresError: scored.error,
    scoresLoading: scored.isLoading,
    refetch: () => Promise.all([exec.refetch(), scored.refetch()]),
  };
}
