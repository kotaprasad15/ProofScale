import type { TestRunResult } from '@proofscale/shared';

export interface TelemetryPoint {
  t: number;
  rps: number;
  p95: number | null;
  errorPct: number;
}

/** Buckets recorded samples into a time series: requests per second, p95 latency and error %. */
export function telemetryFromResult(result: TestRunResult | null | undefined, buckets = 30): TelemetryPoint[] {
  if (!result?.samples?.length) return [];
  const start = Date.parse(result.startedAt);
  const duration = Math.max(1, result.durationSeconds);
  const step = Math.max(1, Math.ceil(duration / buckets));
  const grouped = new Map<number, { latencies: number[]; errors: number }>();
  for (const sample of result.samples) {
    const offset = (Date.parse(sample.timestamp) - start) / 1000;
    if (!Number.isFinite(offset) || !Number.isFinite(sample.latencyMs)) continue;
    const t = Math.max(0, Math.floor(offset / step) * step);
    const bucket = grouped.get(t) ?? { latencies: [], errors: 0 };
    bucket.latencies.push(sample.latencyMs);
    if (!sample.ok) bucket.errors += 1;
    grouped.set(t, bucket);
  }
  return [...grouped]
    .sort(([a], [b]) => a - b)
    .map(([t, bucket]) => {
      const sorted = bucket.latencies.sort((a, b) => a - b);
      const width = Math.max(1, Math.min(step, duration - t));
      return {
        t,
        rps: sorted.length / width,
        p95: sorted.length ? sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)] : null,
        errorPct: sorted.length ? (bucket.errors / sorted.length) * 100 : 0,
      };
    });
}

/** Error classes recorded by the worker, most frequent first. */
export function errorClasses(result: TestRunResult | null | undefined) {
  const counts = new Map<string, number>();
  for (const sample of result?.samples ?? []) {
    if (sample.ok) continue;
    const key = sample.errorType ?? (sample.status ? `http_${sample.status}` : 'unknown');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

export function errorClassLabel(key: string) {
  const labels: Record<string, string> = {
    timeout: 'Timed out',
    dns_failure: 'DNS lookup failed',
    connection_failure: 'Connection failed',
    aborted: 'Aborted',
    http_error: 'HTTP error status',
    invalid_target: 'Invalid target',
    rate_limit_rejection: 'Rate limited by target',
    unknown: 'Unknown error',
  };
  if (labels[key]) return labels[key];
  if (key.startsWith('http_')) return `HTTP ${key.slice(5)}`;
  return key;
}
