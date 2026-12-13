import type { SummaryMetrics, Thresholds, ScoreBreakdown } from "../schemas/index.js";
import { calculateReadinessScore } from "../scoring/ScoringEngine.js";
import { generateFindings, GeneratedFinding } from "../scoring/FindingsGenerator.js";
import type { TestPlanThresholds, TestRunResult } from "./types.js";

/** Readiness score, metrics summary and findings for a finished server-side run. */
export interface RunScoring {
  summaryMetrics: SummaryMetrics;
  scoreBreakdown: ScoreBreakdown;
  findings: GeneratedFinding[];
}

/**
 * Converts a server-side TestRunResult into the SummaryMetrics shape the
 * scoring engine (and the Overview/Reports pages) already understand.
 * Every number comes from the recorded samples or the computed result.
 */
export function summaryMetricsFromResult(result: TestRunResult): SummaryMetrics {
  const latencies = result.samples.map(s => s.latencyMs);
  const round = (n: number) => Math.round(n * 100) / 100;

  const statusCodes: Record<string, number> = {};
  let timeouts = 0;
  for (const s of result.samples) {
    if (typeof s.status === "number") {
      const key = String(s.status);
      statusCodes[key] = (statusCodes[key] ?? 0) + 1;
    }
    if (s.errorType === "timeout") timeouts += 1;
  }

  return {
    totalRequests: result.totalRequests,
    successfulRequests: result.successfulRequests,
    failedRequests: result.failedRequests,
    throughputRps: result.requestsPerSecond,
    p50Ms: result.p50LatencyMs,
    p95Ms: result.p95LatencyMs,
    p99Ms: result.p99LatencyMs,
    minMs: latencies.length ? round(Math.min(...latencies)) : 0,
    maxMs: latencies.length ? round(Math.max(...latencies)) : 0,
    avgMs: latencies.length ? round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0,
    errorRate: Math.min(Math.max(result.errorRatePercent / 100, 0), 1),
    statusCodes,
    timeouts
  };
}

/** Maps plan thresholds (percent / ms naming) onto the scoring engine's Thresholds. */
export function scoringThresholdsFromPlan(t: TestPlanThresholds | undefined): Thresholds {
  return {
    maxP95Ms: t?.p95LatencyMs ?? 2000,
    maxP99Ms: t?.p99LatencyMs ?? 5000,
    maxErrorRate: t?.maxErrorRatePercent !== undefined ? t.maxErrorRatePercent / 100 : 0.01,
    minRps: t?.minRequestsPerSecond
  };
}

/** Scores a completed server-side run with the same engine the k6 path uses. */
export function scoreRunResult(result: TestRunResult, planThresholds?: TestPlanThresholds): RunScoring {
  const summaryMetrics = summaryMetricsFromResult(result);
  const thresholds = scoringThresholdsFromPlan(planThresholds);
  return {
    summaryMetrics,
    scoreBreakdown: calculateReadinessScore(summaryMetrics, thresholds, result.durationSeconds),
    findings: generateFindings(summaryMetrics, thresholds)
  };
}
