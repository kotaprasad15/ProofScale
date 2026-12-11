// Narrow imports: the package root also loads zod, which public pages do not need.
import { CATEGORY_WEIGHTS } from '@proofscale/shared/constants';
import { TEST_EXEC_LIMITS } from '@proofscale/shared/limits';
import { PresetDefinitions } from '@proofscale/shared/presets';
import { fmtInt } from './format';

export type VerdictTone = 'ready' | 'conditional' | 'investigate' | 'not-ready' | 'none';

export interface Verdict {
  label: string;
  tone: VerdictTone;
  summary: string;
}

/** Score bands match the scoring engine (mvp-1): 90, 75 and 50. */
export function verdictFor(score: number | null | undefined): Verdict {
  if (score == null || !Number.isFinite(score)) return { label: 'Not scored', tone: 'none', summary: 'No completed run yet.' };
  if (score >= 90) return { label: 'Ready', tone: 'ready', summary: 'Inside every limit you declared.' };
  if (score >= 75) return { label: 'Conditionally ready', tone: 'conditional', summary: 'Ready, with conditions worth checking.' };
  if (score >= 50) return { label: 'Needs investigation', tone: 'investigate', summary: 'Some signals need attention before release.' };
  return { label: 'Not ready', tone: 'not-ready', summary: 'A critical signal failed or the score is below 50.' };
}

export const READINESS_BANDS = [
  { from: 90, to: 100, label: 'Ready', tone: 'ready' as const },
  { from: 75, to: 89, label: 'Conditionally ready', tone: 'conditional' as const },
  { from: 50, to: 74, label: 'Needs investigation', tone: 'investigate' as const },
  { from: 0, to: 49, label: 'Not ready', tone: 'not-ready' as const },
];

export const SCORE_CATEGORIES = [
  { key: 'reliability', name: 'Reliability', weight: Math.round(CATEGORY_WEIGHTS.reliability * 100), question: 'Do requests succeed?' },
  { key: 'latency', name: 'Latency', weight: Math.round(CATEGORY_WEIGHTS.latency * 100), question: 'Do responses stay inside the budget?' },
  { key: 'capacityBehavior', name: 'Capacity behaviour', weight: Math.round(CATEGORY_WEIGHTS.capacityBehavior * 100), question: 'Does throughput hold up under load?' },
  { key: 'stability', name: 'Stability', weight: Math.round(CATEGORY_WEIGHTS.stability * 100), question: 'Does performance stay consistent?' },
  { key: 'readinessHygiene', name: 'Readiness hygiene', weight: Math.round(CATEGORY_WEIGHTS.readinessHygiene * 100), question: 'Are health checks and thresholds in place?' },
] as const;

export type CategoryKey = (typeof SCORE_CATEGORIES)[number]['key'];

export const LIMITS = TEST_EXEC_LIMITS;

/** An error rate above this caps the score at 49 (Not ready). */
export const HARD_CAP_ERROR_RATE_PERCENT = 5;
export const HARD_CAP_SCORE = 49;

/** Every enforced limit, as label and value, for spec tables. */
export const PLATFORM_LIMITS: Array<[string, string]> = [
  ['Virtual users per run', `${LIMITS.MAX_VIRTUAL_USERS}`],
  ['Run length', `${LIMITS.MAX_DURATION_SECONDS} s`],
  ['Requests per second', `${LIMITS.MAX_REQUESTS_PER_SECOND}`],
  ['Requests per plan', `${LIMITS.MAX_REQUESTS_PER_PLAN}`],
  ['Timeout per request', `${fmtInt(LIMITS.MIN_REQUEST_TIMEOUT_MS)} to ${fmtInt(LIMITS.MAX_REQUEST_TIMEOUT_MS)} ms`],
  ['Request body', `${LIMITS.MAX_REQUEST_BODY_BYTES / 1024} KB`],
  ['Redirects followed, same origin only', `${LIMITS.MAX_REDIRECTS}`],
  ['Error rate that caps the score', `above ${HARD_CAP_ERROR_RATE_PERCENT}% → ${HARD_CAP_SCORE}`],
];


export type PresetKey = keyof typeof PresetDefinitions;

export interface Preset {
  key: PresetKey;
  name: string;
  short: string;
  description: string;
  virtualUsers: number;
  durationSeconds: number;
  timeoutMs: number;
  p95Ms: number;
  p99Ms: number;
  errorBudgetPercent: number;
}

/**
 * Display names and descriptions written for this worker: every virtual user
 * starts at once (there is no ramp-up), and the shared rate limit caps
 * requests per second for the whole run.
 */
const PRESET_COPY: Record<PresetKey, { name: string; description: string }> = {
  smoke: { name: 'Smoke', description: 'Two users for 30 seconds. Checks that every request answers before you send more.' },
  baseline: { name: 'Baseline', description: 'Moderate, steady load for 2 minutes. Typical response times to compare later runs against.' },
  load: { name: 'Steady load', description: 'A normal busy level held for 1 minute.' },
  ramp: { name: 'Capacity', description: 'A heavier load held for 5 minutes, to see whether response times hold up.' },
  stress: { name: 'Stress', description: 'The platform maximum of 50 users for 90 seconds, to see whether errors appear at full load.' },
  spike: { name: 'Spike', description: 'A one-minute burst at 50 users, judged against looser limits.' },
  short_soak: { name: 'Soak', description: 'Moderate load for 5 minutes. Watches for slow drift such as leaks or growing queues.' },
};

/** The seven presets from the shared plan schema, fewest users first, clamped to the enforced limits. */
export const PRESETS: Preset[] = (Object.keys(PresetDefinitions) as PresetKey[])
  .map(key => {
    const preset = PresetDefinitions[key];
    return {
      key,
      name: PRESET_COPY[key].name,
      short: PRESET_COPY[key].name,
      description: PRESET_COPY[key].description,
      virtualUsers: Math.min(preset.loadProfile.virtualUsers, LIMITS.MAX_VIRTUAL_USERS),
      durationSeconds: Math.min(preset.loadProfile.durationSeconds, LIMITS.MAX_DURATION_SECONDS),
      timeoutMs: preset.loadProfile.timeoutMs,
      p95Ms: preset.thresholds.maxP95Ms,
      p99Ms: preset.thresholds.maxP99Ms ?? preset.thresholds.maxP95Ms * 2,
      errorBudgetPercent: Math.round(preset.thresholds.maxErrorRate * 1000) / 10,
    };
  })
  .sort((a, b) => a.virtualUsers - b.virtualUsers || a.durationSeconds - b.durationSeconds);

export function presetByKey(key: string | null | undefined): Preset | undefined {
  return PRESETS.find(preset => preset.key === key);
}
