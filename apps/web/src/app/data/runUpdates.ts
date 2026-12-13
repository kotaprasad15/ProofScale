import type { TestRun } from '@proofscale/shared';
import type { QueryClient } from '@tanstack/react-query';

/** Run states in which the worker is still working; progress keeps changing. */
export const ACTIVE_STATES = ['queued', 'starting', 'running', 'cancelling'];

/** What the server sends each time a run changes: the part of the run that moves while it executes. */
export type RunUpdate = Pick<TestRun, 'id' | 'projectId' | 'testPlanId' | 'status' | 'progress' | 'startedAt' | 'finishedAt' | 'failureReason'>;

export interface StreamEvent { event: string; data: string }

/**
 * Splits text read from an event stream into complete events. Returns the
 * events and whatever trailing text has not been terminated yet.
 */
export function parseEventStream(buffer: string): { events: StreamEvent[]; rest: string } {
  const events: StreamEvent[] = [];
  let rest = buffer;
  let separator: RegExpExecArray | null;
  while ((separator = /\r?\n\r?\n/.exec(rest))) {
    const frame = rest.slice(0, separator.index);
    rest = rest.slice(separator.index + separator[0].length);
    let event = 'message';
    const data: string[] = [];
    for (const line of frame.split(/\r?\n/)) {
      if (!line || line.startsWith(':')) continue;
      const colon = line.indexOf(':');
      const field = colon === -1 ? line : line.slice(0, colon);
      const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
      if (field === 'event') event = value;
      else if (field === 'data') data.push(value);
    }
    if (data.length) events.push({ event, data: data.join('\n') });
  }
  return { events, rest };
}

const isActive = (status: string) => ACTIVE_STATES.includes(status);

/** Copies a live update into the cached run lists and the cached run report. */
export function applyRunUpdate(client: QueryClient, projectId: string, update: RunUpdate) {
  const patch = (run: TestRun): TestRun => ({
    ...run,
    status: update.status,
    progress: update.progress ?? run.progress,
    startedAt: update.startedAt ?? run.startedAt,
    finishedAt: update.finishedAt ?? run.finishedAt,
    failureReason: update.failureReason ?? run.failureReason,
  });

  let known = false;
  let finished = false;
  client.setQueryData<TestRun[]>(['exec-runs', projectId], runs => {
    if (!runs) return runs;
    return runs.map(run => {
      if (run.id !== update.id) return run;
      known = true;
      if (isActive(run.status) && !isActive(update.status)) finished = true;
      return patch(run);
    });
  });
  // A run this page has not seen yet, or one that just ended, needs its full
  // record (plan snapshot, results) rather than only the moving parts.
  if (!known || finished) void client.invalidateQueries({ queryKey: ['exec-runs', projectId] });

  client.setQueryData<{ status: string; progress?: TestRun['progress'] }>(['exec-run', update.id], current =>
    current ? { ...current, status: update.status, progress: update.progress ?? current.progress } : current);
  if (!isActive(update.status)) void client.invalidateQueries({ queryKey: ['exec-run', update.id] });
}
