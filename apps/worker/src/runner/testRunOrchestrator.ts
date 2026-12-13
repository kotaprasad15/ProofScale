import {
  TestRun,
  RunProgress,
  LiveRunStats,
  redactPlanForLogging
} from "@proofscale/shared";
import type { TestRunRepository } from "@proofscale/db";
import { CancellationSignal, executeTestPlan } from "./testWorker.js";

/** How often live progress is saved and pushed to watching browsers. */
export const PROGRESS_INTERVAL_MS = 500;
import { computeRunResult, scoreRunResult, RunScoring } from "@proofscale/shared";

/**
 * Test-run orchestrator.
 *
 * Bridges the persistence layer (TestRunRepository) and the pure execution
 * engine (testWorker.ts). Owns:
 *   - claiming queued runs (atomic status transition)
 *   - driving the worker engine
 *   - persisting live progress
 *   - responding to cancellation flags persisted by the API
 *   - persisting the final TestRunResult (or failure)
 *
 * The in-process executor below is the development adapter. For multi-instance
 * production deployments, replace `InProcessRunExecutor` with an external job
 * queue (BullMQ/SQS/etc.) that hands each claimed run to `runOne()` here —
 * the engine and repository interfaces stay unchanged.
 */

export interface RunOneOptions {
  orgMaxVirtualUsers?: number;
  /** Lease owner id of the worker executing this run. */
  workerId?: string;
}

/** Runs a single run end-to-end: running → completed/cancelled/failed. */
export async function runOne(
  run: TestRun,
  runRepo: TestRunRepository,
  options: RunOneOptions = {}
): Promise<TestRun> {
  const plan = run.envelope;
  if (!plan) {
    return runRepo.update(run.id, {
      status: "failed",
      failureReason: "Run is missing its test-plan envelope snapshot."
    });
  }

  const workerId = options.workerId || `worker_${process.pid.toString(36)}`;
  const cancellation = new CancellationSignal();
  activeCancellations.set(run.id, cancellation);

  let progressTimer: ReturnType<typeof setInterval> | null = null;

  try {
    await runRepo.update(run.id, { status: "running", startedAt: new Date(), workerId });

    // Live progress: every response updates the counters, and every half
    // second the snapshot is saved (which also tells the API, so watching
    // browsers see it straight away). Every second the persisted status is
    // checked, so a cancellation made through the API stops this engine.
    const stats = new LiveRunStats(Date.now(), plan.durationSeconds);
    let tick = 0;
    let saving = false;
    progressTimer = setInterval(async () => {
      tick += 1;
      if (tick % 2 === 0) {
        try {
          const fresh = await runRepo.getById(run.id);
          if (fresh && fresh.status === "cancelling" && !cancellation.isCancelled) {
            cancellation.cancel(fresh.cancelReason || "Cancelled by user");
          }
        } catch {}
      }
      // Skip a beat rather than queue writes if the database is slow.
      if (saving) return;
      saving = true;
      const progress: RunProgress = stats.snapshot();
      runRepo.update(run.id, { progress }).catch(() => {}).finally(() => { saving = false; });
    }, PROGRESS_INTERVAL_MS);

    const execution = await executeTestPlan(plan, cancellation, { ...options, onSample: sample => stats.add(sample) });
    if (progressTimer) clearInterval(progressTimer);

    const result = computeRunResult({
      runId: run.id,
      plan,
      samples: execution.samples,
      startedAtMs: execution.startedAtMs,
      finishedAtMs: execution.finishedAtMs,
      cancelled: execution.cancelled
    });

    if (execution.cancelled) {
      return await runRepo.update(run.id, {
        status: "cancelled",
        finishedAt: new Date(execution.finishedAtMs),
        result,
        cancelReason: execution.cancelReason || "Cancelled by user"
      });
    }

    // Score the run with the same engine the k6 path uses, so completed
    // dashboard runs show up on Overview and Reports. A scoring error must
    // never turn a finished run into a failed one.
    let scoring: RunScoring | undefined;
    // A run that sent no requests has nothing to score, so it stays unscored.
    try {
      if (result.totalRequests > 0) scoring = scoreRunResult(result, plan.thresholds);
    } catch (scoreErr: any) {
      console.error(`Scoring run '${run.id}' failed:`, scoreErr?.message);
    }

    return await runRepo.update(run.id, {
      status: "completed",
      finishedAt: new Date(execution.finishedAtMs),
      result,
      scoring
    });
  } catch (err: any) {
    if (progressTimer) clearInterval(progressTimer);
    // Cancellation raced with completion: honour the cancel flag.
    if (cancellation.isCancelled) {
      return await runRepo.update(run.id, {
        status: "cancelled",
        finishedAt: new Date(),
        cancelReason: cancellation.cancelReason || "Cancelled by user"
      });
    }
    return await runRepo.update(run.id, {
      status: "failed",
      finishedAt: new Date(),
      failureReason: String(err?.message || err || "Unknown execution error").slice(0, 500)
    });
  } finally {
    activeCancellations.delete(run.id);
  }
}

/**
 * Registry of in-flight cancellations. The API flips these via
 * `requestCancellation`; the engine checks the signal between requests.
 */
const activeCancellations = new Map<string, CancellationSignal>();

export function requestCancellation(runId: string, reason: string): boolean {
  const signal = activeCancellations.get(runId);
  if (signal) {
    signal.cancel(reason);
    return true;
  }
  return false;
}
