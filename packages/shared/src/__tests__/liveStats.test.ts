import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { LiveRunStats } from "../testExec/liveStats.js";

describe("Live run statistics", () => {
  test("counts responses, failures, recent rate and latency percentiles as they arrive", () => {
    const start = 1_000_000;
    const stats = new LiveRunStats(start, 60);
    assert.equal(stats.snapshot(start).totalRequests, 0);
    assert.equal(stats.snapshot(start).p95LatencyMs, undefined);

    // 20 responses over the first 4 seconds, 2 of them failures, latencies 10..200 ms.
    for (let i = 1; i <= 20; i++) stats.add({ ok: i % 10 !== 0, latencyMs: i * 10 }, start + i * 200);
    const at4s = stats.snapshot(start + 4000);
    assert.equal(at4s.totalRequests, 20);
    assert.equal(at4s.successfulRequests, 18);
    assert.equal(at4s.failedRequests, 2);
    assert.equal(at4s.elapsedSeconds, 4);
    assert.equal(at4s.currentRps, 5.5); // 11 responses in the last 2 s
    assert.equal(at4s.p50LatencyMs, 100);
    assert.equal(at4s.p95LatencyMs, 190);

    // Nothing new for a while: the rate drops to zero but the totals stay.
    const quiet = stats.snapshot(start + 10_000);
    assert.equal(quiet.currentRps, 0);
    assert.equal(quiet.totalRequests, 20);
  });

  test("elapsed time never passes the planned duration and memory stays bounded", () => {
    const stats = new LiveRunStats(0, 5);
    for (let i = 0; i < 5000; i++) stats.add({ ok: true, latencyMs: i < 4500 ? 1000 : 5 }, i);
    const snapshot = stats.snapshot(9000);
    assert.equal(snapshot.elapsedSeconds, 5);
    assert.equal(snapshot.totalRequests, 5000);
    // Only the latest 500 responses count toward the live percentiles.
    assert.equal(snapshot.p95LatencyMs, 5);
  });
});
