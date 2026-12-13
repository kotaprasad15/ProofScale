import { db, testRuns, runEvents, testPlans, targets } from "@proofscale/db";
import { eq, and, lt, or, isNull, inArray } from "drizzle-orm";
import crypto from "node:crypto";

export interface ClaimedJob {
  run: typeof testRuns.$inferSelect;
  plan: typeof testPlans.$inferSelect;
  target: typeof targets.$inferSelect;
}

export class QueueManager {
  /**
   * Atomically claims the next available queued test run from the database.
   */
  static async claimNextJob(
    workerId: string,
    leaseDurationSeconds = 60,
    targetRunId?: string
  ): Promise<ClaimedJob | null> {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + leaseDurationSeconds * 1000);

    // 1. Find next queued run (or specific runId if provided)
    const query = db
      .select()
      .from(testRuns)
      .where(
        // Only legacy k6 runs: server_side runs are consumed by
        // serverSideRunService and must never be picked up here.
        targetRunId
          ? and(eq(testRuns.id, targetRunId), eq(testRuns.status, "queued"), eq(testRuns.runKind, "k6"))
          : and(eq(testRuns.status, "queued"), eq(testRuns.runKind, "k6"))
      )
      .limit(1);

    const [queuedRun] = await query;

    if (!queuedRun) {
      return null;
    }

    // 2. Atomically transition status to 'starting' and claim lease
    const [updatedRun] = await db
      .update(testRuns)
      .set({
        status: "starting",
        workerId,
        leaseOwner: workerId,
        leaseExpiresAt,
        attemptCount: queuedRun.attemptCount + 1,
        startedAt: now,
        updatedAt: now
      })
      .where(and(eq(testRuns.id, queuedRun.id), eq(testRuns.status, "queued")))
      .returning();

    if (!updatedRun) {
      // Race condition: job was claimed by another worker
      return null;
    }

    // 3. Fetch plan and target details
    const [plan] = await db.select().from(testPlans).where(eq(testPlans.id, updatedRun.planId));
    const [target] = await db.select().from(targets).where(eq(targets.id, updatedRun.targetId));

    // 4. Log worker claim event
    await db.insert(runEvents).values({
      id: `evt_${crypto.randomUUID().slice(0, 8)}`,
      runId: updatedRun.id,
      eventType: "starting",
      message: `Job claimed by worker '${workerId}' (Lease expires in ${leaseDurationSeconds}s)`
    });

    return {
      run: updatedRun,
      plan,
      target
    };
  }

  /**
   * Periodically extends the lease timer for an actively running job.
   */
  static async renewLease(runId: string, workerId: string, leaseDurationSeconds = 60): Promise<boolean> {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + leaseDurationSeconds * 1000);

    const [updated] = await db
      .update(testRuns)
      .set({
        leaseExpiresAt,
        updatedAt: now
      })
      .where(and(eq(testRuns.id, runId), eq(testRuns.leaseOwner, workerId)))
      .returning();

    return !!updated;
  }

  /**
   * Clears the lease once a run has reached a terminal state.
   */
  static async releaseLease(runId: string, workerId: string): Promise<void> {
    await db
      .update(testRuns)
      .set({ leaseOwner: null, leaseExpiresAt: null })
      .where(and(eq(testRuns.id, runId), eq(testRuns.leaseOwner, workerId)));
  }

  /**
   * Scans for abandoned or expired leases and reclaims or fails them.
   *
   * A run is abandoned when it is starting/running/cancelling and either
   *   - its lease expired (the owning worker stopped renewing it), or
   *   - it has no lease at all and has not been touched for
   *     `unleasedStaleSeconds` (runs claimed before leases existed).
   *
   * What happens next:
   *   - cancelling            -> cancelled (the user already asked to stop it)
   *   - server_side, running  -> failed (it already sent traffic to the target,
   *                              so silently re-running it would double the load)
   *   - otherwise             -> queued again, or failed after maxAttempts
   *
   * Every update is conditional on the row still being abandoned, so several
   * workers (or both loops in one worker) can call this concurrently.
   */
  static async reclaimExpiredLeases(maxAttempts = 3, unleasedStaleSeconds = 300): Promise<number> {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - unleasedStaleSeconds * 1000);
    const activeStatuses = ["starting", "running", "cancelling"] as const;

    const abandoned = or(
      lt(testRuns.leaseExpiresAt, now),
      and(isNull(testRuns.leaseExpiresAt), lt(testRuns.updatedAt, staleBefore))
    );

    const expiredJobs = await db
      .select()
      .from(testRuns)
      .where(and(inArray(testRuns.status, activeStatuses as any), abandoned));

    let reclaimedCount = 0;

    for (const job of expiredJobs) {
      const stillAbandoned = and(eq(testRuns.id, job.id), eq(testRuns.status, job.status), abandoned);
      const clearLease = { workerId: null, leaseOwner: null, leaseExpiresAt: null, updatedAt: now };

      let outcome: { status: "queued" | "failed" | "cancelled"; message: string; errorMessage?: string };
      if (job.status === "cancelling") {
        outcome = {
          status: "cancelled",
          message: "Worker stopped while cancelling. Marked as cancelled."
        };
      } else if (job.runKind === "server_side" && job.status === "running") {
        outcome = {
          status: "failed",
          errorMessage: "The worker running this test stopped responding before it finished. Start the run again to retest.",
          message: "Worker lease expired while the run was sending traffic. Marked as failed instead of retrying."
        };
      } else if (job.attemptCount >= maxAttempts) {
        outcome = {
          status: "failed",
          errorMessage: `Worker lease expired after ${job.attemptCount} attempts. Job failed.`,
          message: `Worker lease expired. Reached maximum attempt count (${maxAttempts}). Marked as failed.`
        };
      } else {
        outcome = {
          status: "queued",
          message: `Worker lease expired. Re-queued job for attempt #${job.attemptCount + 1}.`
        };
      }

      const set: Record<string, unknown> = { ...clearLease, status: outcome.status };
      if (outcome.status === "queued") {
        set.startedAt = null;
        set.progressJson = null;
      } else {
        set.finishedAt = now;
        if (outcome.errorMessage) set.errorMessage = outcome.errorMessage;
        if (outcome.status === "cancelled" && !job.cancelReason) set.cancelReason = "Cancelled by user";
      }

      const updated = await db
        .update(testRuns)
        .set(set as any)
        .where(stillAbandoned)
        .returning({ id: testRuns.id });
      if (updated.length === 0) continue; // another reclaimer or the worker got there first

      await db.insert(runEvents).values({
        id: `evt_${crypto.randomUUID().slice(0, 8)}`,
        runId: job.id,
        eventType: outcome.status,
        message: outcome.message
      });
      reclaimedCount++;
    }

    return reclaimedCount;
  }
}
