import assert from "node:assert";
import { test, describe, before, after } from "node:test";
import http from "node:http";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import {
  TestPlan,
  computeRunResult,
  scoreRunResult,
  summaryMetricsFromResult,
  scoringThresholdsFromPlan
} from "@proofscale/shared";
import { db, drizzleRepositories, testRuns, findings } from "@proofscale/db";
import { runOne } from "../runner/testRunOrchestrator.js";

/**
 * Scoring for server-side ("Approve and run") runs.
 * All HTTP traffic targets a local mock server, never external endpoints.
 */

const PORT = 47192;

function makePlan(overrides: Partial<TestPlan> = {}): TestPlan {
  const now = new Date().toISOString();
  return {
    id: "plan_smoke_01",
    projectId: "proj_demo_01",
    name: "Scoring Plan",
    targetBaseUrl: `http://127.0.0.1:${PORT}`,
    environment: "staging",
    durationSeconds: 5,
    virtualUsers: 2,
    maxRequestsPerSecond: 20,
    requestTimeoutMs: 2000,
    requests: [{ id: "req_1", name: "Products", method: "GET", path: "/ok", enabled: true }],
    thresholds: { p95LatencyMs: 500, maxErrorRatePercent: 1 },
    status: "approved",
    createdBy: "usr_admin_01",
    createdAt: now,
    updatedAt: now,
    ...overrides
  };
}

function sample(i: number, ok: boolean, extra: Record<string, unknown> = {}) {
  return {
    requestId: "r",
    requestName: "r",
    virtualUserId: 0,
    method: "GET",
    status: ok ? 200 : 500,
    latencyMs: i + 1,
    ok,
    timestamp: new Date().toISOString(),
    ...extra
  };
}

let server: http.Server;

before(async () => {
  server = http.createServer((req, res) => {
    if (req.url === "/ok") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end('{"ok":true}');
    } else {
      res.writeHead(500);
      res.end("boom");
    }
  });
  await new Promise<void>(resolve => server.listen(PORT, "127.0.0.1", resolve));
});

after(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
});

describe("Scoring a server-side run result", () => {
  test("maps the run result onto summary metrics", () => {
    const now = Date.now();
    const samples = [
      ...Array.from({ length: 98 }, (_, i) => sample(i, true)),
      sample(98, false),
      sample(99, false, { status: undefined, errorType: "timeout" })
    ];
    const result = computeRunResult({
      runId: "run_m",
      plan: makePlan(),
      samples,
      startedAtMs: now,
      finishedAtMs: now + 10_000
    });
    const m = summaryMetricsFromResult(result);
    assert.strictEqual(m.totalRequests, 100);
    assert.strictEqual(m.failedRequests, 2);
    assert.strictEqual(m.errorRate, 0.02);
    assert.strictEqual(m.throughputRps, 10);
    assert.strictEqual(m.p95Ms, 95);
    assert.strictEqual(m.minMs, 1);
    assert.strictEqual(m.maxMs, 100);
    assert.strictEqual(m.timeouts, 1);
    assert.deepStrictEqual(m.statusCodes, { "200": 98, "500": 1 });
  });

  test("converts plan thresholds from percent to the engine's fractions", () => {
    const t = scoringThresholdsFromPlan({ p95LatencyMs: 300, maxErrorRatePercent: 2.5, minRequestsPerSecond: 7 });
    assert.deepStrictEqual(t, { maxP95Ms: 300, maxP99Ms: 5000, maxErrorRate: 0.025, minRps: 7 });
    assert.strictEqual(scoringThresholdsFromPlan(undefined).maxErrorRate, 0.01);
  });

  test("a heavy error rate is capped below 50 and labelled Not ready", () => {
    const now = Date.now();
    const samples = Array.from({ length: 100 }, (_, i) => sample(i, i >= 20)); // 20% errors
    const result = computeRunResult({ runId: "run_e", plan: makePlan(), samples, startedAtMs: now, finishedAtMs: now + 10_000 });
    const { scoreBreakdown, findings: generated } = scoreRunResult(result, makePlan().thresholds);
    assert.ok(scoreBreakdown.overallScore < 50);
    assert.strictEqual(scoreBreakdown.label, "Not ready");
    assert.ok(generated.length > 0);
  });
});

describe("Worker run path", () => {
  test("a completed run is saved with a score out of 100, metrics and findings", async () => {
    const runId = `run_${crypto.randomUUID().slice(0, 8)}`;
    const plan = makePlan();
    const created = await drizzleRepositories.testRuns.create({
      id: runId,
      testPlanId: plan.id,
      projectId: plan.projectId,
      organizationId: "org_default_01",
      targetBaseUrl: plan.targetBaseUrl,
      environment: plan.environment,
      requestedByUserId: "usr_admin_01",
      envelope: plan
    });

    const finished = await runOne(created, drizzleRepositories.testRuns);
    assert.strictEqual(finished.status, "completed", String(finished.failureReason));
    assert.ok(finished.result && finished.result.totalRequests > 0);

    const [row] = await db.select().from(testRuns).where(eq(testRuns.id, runId));
    assert.ok(typeof row.score === "number" && row.score >= 0 && row.score <= 100);
    assert.ok(row.readinessLabel);
    assert.ok(row.confidence);
    const breakdown = JSON.parse(row.scoreBreakdownJson!);
    assert.strictEqual(breakdown.overallScore, row.score);
    const metrics = JSON.parse(row.summaryMetricsJson!);
    assert.strictEqual(metrics.totalRequests, finished.result!.totalRequests);
    assert.strictEqual(metrics.errorRate, 0);

    // Healthy target: no findings beyond informational ones, and none duplicated on rescoring.
    const before = await db.select().from(findings).where(eq(findings.runId, runId));
    await drizzleRepositories.testRuns.update(runId, {
      scoring: scoreRunResult(finished.result!, plan.thresholds)
    });
    const afterRescore = await db.select().from(findings).where(eq(findings.runId, runId));
    assert.strictEqual(afterRescore.length, before.length);
  });

  test("a failing target produces a low score and saved findings", async () => {
    const runId = `run_${crypto.randomUUID().slice(0, 8)}`;
    const plan = makePlan({
      requests: [{ id: "req_1", name: "Broken", method: "GET", path: "/broken", enabled: true }]
    });
    const created = await drizzleRepositories.testRuns.create({
      id: runId,
      testPlanId: plan.id,
      projectId: plan.projectId,
      organizationId: "org_default_01",
      targetBaseUrl: plan.targetBaseUrl,
      environment: plan.environment,
      requestedByUserId: "usr_admin_01",
      envelope: plan
    });

    const finished = await runOne(created, drizzleRepositories.testRuns);
    assert.strictEqual(finished.status, "completed", String(finished.failureReason));

    const [row] = await db.select().from(testRuns).where(eq(testRuns.id, runId));
    assert.ok(row.score !== null && row.score < 50);
    assert.strictEqual(row.readinessLabel, "Not ready");
    const saved = await db.select().from(findings).where(eq(findings.runId, runId));
    assert.ok(saved.length > 0);
  });
});
