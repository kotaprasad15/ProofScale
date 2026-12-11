/**
 * The built-in test presets. Kept free of zod (type imports only) so the web
 * app can import them through "@proofscale/shared/presets" without loading the
 * validation library. Re-exported from schemas/testPlan.ts and the package root.
 */
import type { TestProfile } from "./schemas/common.js";
import type { LoadProfile, Thresholds } from "./schemas/testPlan.js";

export const PresetDefinitions: Record<TestProfile, {
  name: string;
  description: string;
  loadProfile: LoadProfile;
  thresholds: Thresholds;
}> = {
  smoke: {
    name: "Smoke Test",
    description: "Low concurrency check to verify endpoint health and system connectivity.",
    loadProfile: { virtualUsers: 2, durationSeconds: 30, rampUpSeconds: 5, timeoutMs: 5000 },
    thresholds: { maxP95Ms: 1000, maxP99Ms: 2500, maxErrorRate: 0.00 }
  },
  baseline: {
    name: "Baseline Performance Test",
    description: "Moderate sustained load to measure standard response times and throughput.",
    loadProfile: { virtualUsers: 10, durationSeconds: 120, rampUpSeconds: 15, timeoutMs: 5000 },
    thresholds: { maxP95Ms: 1500, maxP99Ms: 3000, maxErrorRate: 0.01 }
  },
  load: {
    name: "Sustained Load Test",
    description: "Nominal SLA validation under steady concurrency.",
    loadProfile: { virtualUsers: 25, durationSeconds: 60, rampUpSeconds: 10, timeoutMs: 5000 },
    thresholds: { maxP95Ms: 1500, maxP99Ms: 3000, maxErrorRate: 0.01 }
  },
  ramp: {
    name: "Ramp-Up Capacity Test",
    description: "Gradually increasing virtual users to observe concurrency degradation boundaries.",
    loadProfile: { virtualUsers: 30, durationSeconds: 300, rampUpSeconds: 60, timeoutMs: 5000 },
    thresholds: { maxP95Ms: 2000, maxP99Ms: 4000, maxErrorRate: 0.02 }
  },
  stress: {
    name: "Stress Test",
    description: "Burst limit search to find system break points and saturation limits.",
    loadProfile: { virtualUsers: 50, durationSeconds: 90, rampUpSeconds: 15, timeoutMs: 5000 },
    thresholds: { maxP95Ms: 2500, maxP99Ms: 5000, maxErrorRate: 0.02 }
  },
  spike: {
    name: "Spike Test",
    description: "Brief high-concurrency surge to test burst resilience and recovery.",
    loadProfile: { virtualUsers: 50, durationSeconds: 60, rampUpSeconds: 5, timeoutMs: 5000 },
    thresholds: { maxP95Ms: 3000, maxP99Ms: 6000, maxErrorRate: 0.05 }
  },
  short_soak: {
    name: "Short Soak Test",
    description: "Sustained moderate load over 5 minutes to detect memory leaks or queue buildup.",
    loadProfile: { virtualUsers: 15, durationSeconds: 300, rampUpSeconds: 30, timeoutMs: 5000 },
    thresholds: { maxP95Ms: 1500, maxP99Ms: 3500, maxErrorRate: 0.01 }
  }
};
