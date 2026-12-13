import { drizzleRepositories, TestRunRepository } from "@proofscale/db";
import { eq, and } from "drizzle-orm";
import { db, testRuns } from "@proofscale/db";
import crypto from "node:crypto";
import { runOne, requestCancellation, RunOneOptions } from "../runner/testRunOrchestrator.js";
import { QueueManager } from "../queue/QueueManager.js";

/**
 * Server-side run service: the queue consumer.
 *
 * Polls the test_runs table for queued server_side runs and executes them via
 * the orchestrator. This mirrors the k6 worker loop and keeps the worker
 * replaceable by an external queue: swap this poller for a real queue
 * consumer and the engine/repository stay untouched.
 */

let running = false;
let consecutiveErrors = 0;

/**
 * Lease settings. A claimed run holds a lease that the executing worker renews
 * every LEASE_RENEW_MS. If the worker crashes, the lease lapses and
 * QueueManager.reclaimExpiredLeases() requeues or fails the run, so it never
 * sits in starting/running forever.
 */
export const SERVER_RUN_LEASE_SECONDS = Math.max(
  15,
  Number(process.env.SERVER_RUN_LEASE_SECONDS) || 60
);
const LEASE_RENEW_MS = Math.floor((SERVER_RUN_LEASE_SECONDS * 1000) / 4);

/** Identifies this worker process as the lease owner. */
export const SERVER_RUN_WORKER_ID =
  process.env.WORKER_ID || `worker_${process.pid.toString(36)}_${crypto.randomUUID().slice(0, 6)}`;

/** Claims the next queued server_side run atomically and takes its lease. */
export async function claimNextServerSideRun(
  runRepo: TestRunRepository,
  workerId: string = SERVER_RUN_WORKER_ID,
  leaseSeconds: number = SERVER_RUN_LEASE_SECONDS
): Promise<string | null> {
  const rows = await db
    .select({ id: testRuns.id, attemptCount: testRuns.attemptCount })
    .from(testRuns)
    .where(and(eq(testRuns.status, "queued"), eq(testRuns.runKind, "server_side")))
    .limit(5);

  for (const { id, attemptCount } of rows) {
    const now = new Date();
    // Atomic transition: only one poller wins per run.
    const updated = await db
      .update(testRuns)
      .set({
        status: "starting",
        workerId,
        leaseOwner: workerId,
        leaseExpiresAt: new Date(now.getTime() + leaseSeconds * 1000),
        attemptCount: (attemptCount ?? 0) + 1,
        updatedAt: now
      })
      .where(and(eq(testRuns.id, id), eq(testRuns.status, "queued")))
      .returning({ id: testRuns.id });

    if (updated.length > 0) {
      void runRepo; // repository used downstream by runOne
      return id;
    }
  }
  return null;
}

/**
 * Executes one claimed run by loading it from the repository, renewing its
 * lease for as long as this process is alive and working on it.
 */
export async function executeClaimedRun(
  runId: string,
  options: RunOneOptions = {},
  workerId: string = SERVER_RUN_WORKER_ID,
  leaseSeconds: number = SERVER_RUN_LEASE_SECONDS
) {
  const heartbeat = setInterval(() => {
    QueueManager.renewLease(runId, workerId, leaseSeconds)
      .then(renewed => {
        if (!renewed) {
          console.error(`Server-side run '${runId}': lease lost to reclaim; stopping execution.`);
          requestCancellation(runId, "Worker lease expired");
        }
      })
      .catch(err => console.error(`Server-side run '${runId}': lease renewal failed:`, err?.message));
  }, Math.min(LEASE_RENEW_MS, (leaseSeconds * 1000) / 4));

  try {
    const run = await drizzleRepositories.testRuns.getById(runId);
    if (!run) return;
    await runOne(run, drizzleRepositories.testRuns, { ...options, workerId });
  } finally {
    clearInterval(heartbeat);
    // Release the lease so a finished run is never picked up by reclaim.
    await QueueManager.releaseLease(runId, workerId).catch(() => {});
  }
}

/** Starts the background polling loop (no-op in tests). */
export function startServerSideRunLoop(options: RunOneOptions = {}, intervalMs = 1500): void {
  if (running) return;
  running = true;

  const tick = async () => {
    if (!running) return;
    try {
      // Requeue or fail runs whose worker died before finishing them.
      await QueueManager.reclaimExpiredLeases();
      const runId = await claimNextServerSideRun(drizzleRepositories.testRuns);
      if (runId) {
        // Fire-and-forget: never block the poll loop while a run executes.
        void executeClaimedRun(runId, options).catch(err =>
          console.error(`Server-side run '${runId}' crashed:`, err?.message)
        );
      }
      consecutiveErrors = 0;
    } catch (err: any) {
      consecutiveErrors += 1;
      if (consecutiveErrors <= 3) {
        console.error("Server-side run poll error:", err?.message);
      }
    } finally {
      setTimeout(tick, intervalMs);
    }
  };

  tick();
}

export function stopServerSideRunLoop(): void {
  running = false;
}

export { requestCancellation };
