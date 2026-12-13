import assert from "node:assert";
import { test, describe, before } from "node:test";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db, drizzleRepositories, organizations, projects, targets, testPlans, testRuns } from "@proofscale/db";
import { QueueManager } from "../queue/QueueManager.js";
import { claimNextServerSideRun, executeClaimedRun } from "../services/serverSideRunService.js";

/**
 * Crash recovery for claimed runs: a worker that dies must not leave a run in
 * starting / running / cancelling forever.
 */
describe("Run leases and crash recovery", () => {
  const PLAN_ID = "plan_lease_01";
  const TARGET_ID = "target_lease_01";

  before(async () => {
    await db.insert(organizations).values({ id: "org_default_01", name: "Acme Engineering Corp", slug: "acme-engineering", ownerId: "usr_admin_01" }).onConflictDoNothing();
    await db.insert(projects).values({ id: "proj_demo_01", organizationId: "org_default_01", name: "Payment Gateway API", environment: "staging" }).onConflictDoNothing();
    await db.insert(targets).values({ id: TARGET_ID, projectId: "proj_demo_01", baseUrl: "http://localhost:4999", environment: "staging", authorizationStatus: "verified", allowedHost: "localhost" }).onConflictDoNothing();
    await db.insert(testPlans).values({ id: PLAN_ID, projectId: "proj_demo_01", name: "Lease plan", version: 1, profile: "smoke", scenariosJson: "[]", loadProfileJson: "{}", thresholdsJson: "{}", scoringVersion: "mvp-1" }).onConflictDoNothing();
  });

  // Each test starts with no other queued runs so claims are deterministic.
  async function clearQueue() {
    await db.update(testRuns).set({ status: "failed" }).where(eq(testRuns.status, "queued"));
  }

  async function insertRun(values: Partial<typeof testRuns.$inferInsert>) {
    const id = `run_lease_${crypto.randomUUID().slice(0, 8)}`;
    await db.insert(testRuns).values({
      id,
      planId: PLAN_ID,
      targetId: TARGET_ID,
      status: "queued",
      requestedByUserId: "usr_admin_01",
      runKind: "server_side",
      ...values
    });
    return id;
  }

  async function getRun(id: string) {
    const [row] = await db.select().from(testRuns).where(eq(testRuns.id, id));
    return row;
  }

  const past = () => new Date(Date.now() - 10_000);
  const future = () => new Date(Date.now() + 60_000);

  test("server-side claim takes a lease and counts the attempt", async () => {
    await clearQueue();
    const id = await insertRun({});
    const claimed = await claimNextServerSideRun(drizzleRepositories.testRuns, "worker_lease_a", 30);
    assert.strictEqual(claimed, id);
    const row = await getRun(id);
    assert.strictEqual(row.status, "starting");
    assert.strictEqual(row.leaseOwner, "worker_lease_a");
    assert.strictEqual(row.attemptCount, 1);
    assert.ok(row.leaseExpiresAt && row.leaseExpiresAt.getTime() > Date.now());
  });

  test("legacy k6 claim never takes a server-side run", async () => {
    await clearQueue();
    const id = await insertRun({});
    const job = await QueueManager.claimNextJob("worker_k6", 30, id);
    assert.strictEqual(job, null);
    assert.strictEqual((await getRun(id)).status, "queued");
  });

  test("renewLease extends only the owner's lease", async () => {
    const id = await insertRun({ status: "running", leaseOwner: "worker_owner", leaseExpiresAt: past() });
    assert.strictEqual(await QueueManager.renewLease(id, "worker_other", 60), false);
    assert.strictEqual(await QueueManager.renewLease(id, "worker_owner", 60), true);
    const row = await getRun(id);
    assert.ok(row.leaseExpiresAt!.getTime() > Date.now());
  });

  test("expired lease on a starting run requeues it", async () => {
    const id = await insertRun({ status: "starting", leaseOwner: "worker_dead", leaseExpiresAt: past(), attemptCount: 1 });
    await QueueManager.reclaimExpiredLeases();
    const row = await getRun(id);
    assert.strictEqual(row.status, "queued");
    assert.strictEqual(row.leaseOwner, null);
    assert.strictEqual(row.leaseExpiresAt, null);
  });

  test("expired lease on a starting run fails it after max attempts", async () => {
    const id = await insertRun({ status: "starting", leaseOwner: "worker_dead", leaseExpiresAt: past(), attemptCount: 3 });
    await QueueManager.reclaimExpiredLeases(3);
    const row = await getRun(id);
    assert.strictEqual(row.status, "failed");
    assert.ok(row.finishedAt);
  });

  test("expired lease on a running server-side run fails it instead of re-running", async () => {
    const id = await insertRun({ status: "running", leaseOwner: "worker_dead", leaseExpiresAt: past(), attemptCount: 1 });
    await QueueManager.reclaimExpiredLeases();
    const row = await getRun(id);
    assert.strictEqual(row.status, "failed");
    assert.match(row.errorMessage || "", /stopped responding/);
    const domain = await drizzleRepositories.testRuns.getById(id);
    assert.strictEqual(domain?.status, "failed");
  });

  test("expired lease on a cancelling run marks it cancelled", async () => {
    const id = await insertRun({ status: "cancelling", leaseOwner: "worker_dead", leaseExpiresAt: past(), cancelReason: "User stop" });
    await QueueManager.reclaimExpiredLeases();
    const row = await getRun(id);
    assert.strictEqual(row.status, "cancelled");
    assert.strictEqual(row.cancelReason, "User stop");
  });

  test("a live lease is left alone", async () => {
    const id = await insertRun({ status: "running", leaseOwner: "worker_alive", leaseExpiresAt: future() });
    await QueueManager.reclaimExpiredLeases();
    assert.strictEqual((await getRun(id)).status, "running");
  });

  test("runs claimed before leases existed are reclaimed once stale", async () => {
    const stale = await insertRun({ status: "running", updatedAt: new Date(Date.now() - 10 * 60_000) });
    const fresh = await insertRun({ status: "running", updatedAt: new Date() });
    await QueueManager.reclaimExpiredLeases(3, 300);
    assert.strictEqual((await getRun(stale)).status, "failed");
    assert.strictEqual((await getRun(fresh)).status, "running");
  });

  test("concurrent reclaimers handle each run once", async () => {
    const id = await insertRun({ status: "starting", leaseOwner: "worker_dead", leaseExpiresAt: past(), attemptCount: 1 });
    await Promise.all([QueueManager.reclaimExpiredLeases(), QueueManager.reclaimExpiredLeases()]);
    const row = await getRun(id);
    assert.strictEqual(row.status, "queued");
  });

  test("a finished run releases its lease so reclaim never touches it", async () => {
    await clearQueue();
    // No envelope: runOne fails the run straight away, exercising the finally path.
    const id = await insertRun({});
    assert.strictEqual(await claimNextServerSideRun(drizzleRepositories.testRuns, "worker_fin", 30), id);
    await executeClaimedRun(id, {}, "worker_fin", 30);
    const row = await getRun(id);
    assert.strictEqual(row.status, "failed");
    assert.strictEqual(row.leaseOwner, null);
    assert.strictEqual(row.leaseExpiresAt, null);
  });
});
