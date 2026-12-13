import type { RequestSample, RunProgress } from "./types.js";
import { percentile } from "./metrics.js";

/** Responses kept for the live latency percentiles. */
const LATENCY_WINDOW = 500;
/** Requests per second is measured over this trailing window. */
const RATE_WINDOW_MS = 2000;

/**
 * Running counters for a test that is still going. The engine calls `add`
 * as each response arrives; `snapshot` turns the counters into the progress
 * the dashboard shows. Memory stays bounded however long the run is.
 */
export class LiveRunStats {
  private total = 0;
  private ok = 0;
  private latencies: number[] = [];
  private latencyCursor = 0;
  private recent: number[] = [];

  constructor(
    private readonly startedAtMs: number,
    private readonly durationSeconds: number
  ) {}

  add(sample: Pick<RequestSample, "ok" | "latencyMs">, nowMs = Date.now()): void {
    this.total += 1;
    if (sample.ok) this.ok += 1;
    if (this.latencies.length < LATENCY_WINDOW) this.latencies.push(sample.latencyMs);
    else {
      this.latencies[this.latencyCursor] = sample.latencyMs;
      this.latencyCursor = (this.latencyCursor + 1) % LATENCY_WINDOW;
    }
    this.recent.push(nowMs);
  }

  snapshot(nowMs = Date.now()): RunProgress {
    const since = nowMs - RATE_WINDOW_MS;
    let drop = 0;
    while (drop < this.recent.length && this.recent[drop] < since) drop += 1;
    if (drop) this.recent.splice(0, drop);

    const elapsedMs = Math.max(0, nowMs - this.startedAtMs);
    const windowSeconds = Math.max(0.5, Math.min(RATE_WINDOW_MS, elapsedMs) / 1000);
    const sorted = [...this.latencies].sort((a, b) => a - b);
    return {
      elapsedSeconds: Math.min(Math.round(elapsedMs / 100) / 10, this.durationSeconds),
      durationSeconds: this.durationSeconds,
      totalRequests: this.total,
      successfulRequests: this.ok,
      failedRequests: this.total - this.ok,
      currentRps: Math.round((this.recent.length / windowSeconds) * 10) / 10,
      p50LatencyMs: sorted.length ? Math.round(percentile(sorted, 50)) : undefined,
      p95LatencyMs: sorted.length ? Math.round(percentile(sorted, 95)) : undefined,
      measuredAt: new Date(nowMs).toISOString()
    };
  }
}
