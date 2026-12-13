import { validateTargetUrl, type PlanEnvironment, type TestPlan, type TestRequestMethod } from '@proofscale/shared';
import { fmtInt, hostOf } from '../../../lib/format';
import { normaliseTargetUrl } from '../../../lib/pendingTarget';
import { LIMITS, PRESETS, presetByKey } from '../../../lib/readiness';

export const METHODS: TestRequestMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
export const BODY_METHODS = new Set<TestRequestMethod>(['POST', 'PUT', 'PATCH']);
/** Mirrors the server's list: transport headers and anything that carries credentials. */
export const BLOCKED_HEADERS = new Set([
  'host',
  'content-length',
  'connection',
  'keep-alive',
  'transfer-encoding',
  'upgrade',
  'proxy-connection',
  'proxy-authorization',
  'proxy-authenticate',
  'te',
  'trailer',
  'authorization',
  'cookie',
  'set-cookie',
]);
export const SECRET_VALUES = [/^bearer\s+/i, /^basic\s+/i, /^token\s+/i, /sk-[a-z0-9]{8,}/i, /ghp_[a-z0-9]{20,}/i];

export const STEPS = ['Target', 'Requests', 'Load', 'Review'] as const;

export interface RequestDraft {
  id: string;
  name: string;
  method: TestRequestMethod;
  path: string;
  query: string;
  headers: string;
  body: string;
  enabled: boolean;
}

export interface Draft {
  name: string;
  targetBaseUrl: string;
  environment: PlanEnvironment;
  authorized: boolean;
  requests: RequestDraft[];
  preset: string | null;
  virtualUsers: string;
  durationSeconds: string;
  maxRequestsPerSecond: string;
  requestTimeoutMs: string;
  p95LatencyMs: string;
  p99LatencyMs: string;
  maxErrorRatePercent: string;
  minRequestsPerSecond: string;
}

export type Errors = Record<string, string>;

export function requestId() {
  return `req_${Math.random().toString(36).slice(2, 10)}`;
}

export function newRequest(index: number): RequestDraft {
  return { id: requestId(), name: index === 0 ? 'First request' : `Request ${index + 1}`, method: 'GET', path: '/', query: '', headers: '', body: '', enabled: true };
}

export const DEFAULT_PRESET = presetByKey('baseline') ?? PRESETS[0];

export function initialDraft(target: string | null): Draft {
  const url = target ? normaliseTargetUrl(target) ?? target : '';
  return {
    name: url ? `Readiness check for ${hostOf(url)}` : '',
    targetBaseUrl: url,
    environment: 'staging',
    authorized: false,
    requests: [newRequest(0)],
    preset: DEFAULT_PRESET.key,
    virtualUsers: String(DEFAULT_PRESET.virtualUsers),
    durationSeconds: String(DEFAULT_PRESET.durationSeconds),
    maxRequestsPerSecond: '50',
    requestTimeoutMs: String(DEFAULT_PRESET.timeoutMs),
    p95LatencyMs: String(DEFAULT_PRESET.p95Ms),
    p99LatencyMs: String(DEFAULT_PRESET.p99Ms),
    maxErrorRatePercent: String(DEFAULT_PRESET.errorBudgetPercent),
    minRequestsPerSecond: '',
  };
}

export function draftFromPlan(plan: TestPlan): Draft {
  const preset = PRESETS.find(
    item =>
      item.virtualUsers === plan.virtualUsers &&
      item.durationSeconds === plan.durationSeconds &&
      item.timeoutMs === plan.requestTimeoutMs &&
      item.p95Ms === plan.thresholds.p95LatencyMs,
  );
  return {
    name: plan.name,
    targetBaseUrl: plan.targetBaseUrl,
    environment: plan.environment,
    authorized: true,
    requests: plan.requests.map(request => ({
      id: request.id || requestId(),
      name: request.name,
      method: request.method,
      path: request.path,
      query: Object.entries(request.query ?? {})
        .map(([key, value]) => `${key}=${value}`)
        .join('\n'),
      headers: Object.entries(request.headers ?? {})
        .map(([key, value]) => `${key}: ${value}`)
        .join('\n'),
      body: request.body === undefined || request.body === null ? '' : JSON.stringify(request.body, null, 2),
      enabled: request.enabled,
    })),
    preset: preset?.key ?? null,
    virtualUsers: String(plan.virtualUsers),
    durationSeconds: String(plan.durationSeconds),
    maxRequestsPerSecond: String(plan.maxRequestsPerSecond),
    requestTimeoutMs: String(plan.requestTimeoutMs),
    p95LatencyMs: plan.thresholds.p95LatencyMs !== undefined ? String(plan.thresholds.p95LatencyMs) : '',
    p99LatencyMs: plan.thresholds.p99LatencyMs !== undefined ? String(plan.thresholds.p99LatencyMs) : '',
    maxErrorRatePercent: plan.thresholds.maxErrorRatePercent !== undefined ? String(plan.thresholds.maxErrorRatePercent) : '',
    minRequestsPerSecond: plan.thresholds.minRequestsPerSecond !== undefined ? String(plan.thresholds.minRequestsPerSecond) : '',
  };
}

/** Parses "Name: value" or "name=value" lines. */
export function parsePairs(text: string): { record: Record<string, string> | null; error: string | null } {
  if (!text.trim()) return { record: null, error: null };
  const record: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const colon = trimmed.indexOf(':');
    const equals = trimmed.indexOf('=');
    const separator = colon > 0 && (equals < 0 || colon < equals) ? colon : equals;
    if (separator <= 0) return { record: null, error: `Write each line as name: value. This line has no name: “${trimmed.slice(0, 40)}”.` };
    record[trimmed.slice(0, separator).trim()] = trimmed.slice(separator + 1).trim();
  }
  return { record, error: null };
}

export function wholeNumber(value: string, min: number, max: number, errors: Errors, key: string, what: string) {
  const text = value.trim();
  const number = Number(text);
  if (!text) errors[key] = `Enter ${what}.`;
  else if (!Number.isInteger(number)) errors[key] = 'Use a whole number.';
  else if (number < min || number > max) errors[key] = `Use ${fmtInt(min)} to ${fmtInt(max)}.`;
}

export function validate(draft: Draft, needsAuthorization: boolean): Errors {
  const errors: Errors = {};
  const name = draft.name.trim();
  if (name.length < 2) errors.name = 'Give the plan a name of at least 2 characters.';
  else if (name.length > 100) errors.name = 'Keep the name to 100 characters or fewer.';

  const url = normaliseTargetUrl(draft.targetBaseUrl);
  if (!draft.targetBaseUrl.trim()) errors.targetBaseUrl = 'Enter the base address of the API to test.';
  else if (!url) errors.targetBaseUrl = 'Enter a full address, such as https://api.example.com.';
  else {
    const issues = validateTargetUrl(url, draft.environment);
    if (issues.length) errors.targetBaseUrl = issues[0].message;
  }
  if (needsAuthorization && !draft.authorized) errors.authorized = 'Confirm that you are allowed to load-test this API.';

  if (!draft.requests.length) errors.requests = 'Add at least one request.';
  else if (draft.requests.length > LIMITS.MAX_REQUESTS_PER_PLAN) errors.requests = `A plan holds at most ${LIMITS.MAX_REQUESTS_PER_PLAN} requests.`;
  else if (!draft.requests.some(request => request.enabled)) errors.requests = 'Switch on at least one request.';

  for (const request of draft.requests) {
    const key = `req.${request.id}`;
    if (!request.name.trim()) errors[`${key}.name`] = 'Name this request.';
    const path = request.path.trim();
    if (!path.startsWith('/')) errors[`${key}.path`] = 'Start the path with a slash, for example /health.';
    else if (path.split(/[/?#]/).includes('..')) errors[`${key}.path`] = 'The path cannot contain .. segments.';
    else if (path.length > 500) errors[`${key}.path`] = 'Keep the path to 500 characters or fewer.';

    const query = parsePairs(request.query);
    if (query.error) errors[`${key}.query`] = query.error;

    const headers = parsePairs(request.headers);
    if (headers.error) errors[`${key}.headers`] = headers.error;
    for (const [header, value] of Object.entries(headers.record ?? {})) {
      if (!/^[a-z0-9-]+$/i.test(header)) errors[`${key}.headers`] = `“${header}” is not a valid header name.`;
      else if (BLOCKED_HEADERS.has(header.toLowerCase())) errors[`${key}.headers`] = `The ${header} header is not allowed. Plans never carry credentials or transport headers.`;
      else if (SECRET_VALUES.some(pattern => pattern.test(value))) errors[`${key}.headers`] = `The ${header} value looks like a secret. Plans cannot carry credentials.`;
      if (errors[`${key}.headers`]) break;
    }

    if (request.body.trim()) {
      if (!BODY_METHODS.has(request.method)) errors[`${key}.body`] = `${request.method} requests cannot have a body. Use POST, PUT or PATCH.`;
      else {
        try {
          JSON.parse(request.body);
          if (new TextEncoder().encode(request.body).length > LIMITS.MAX_REQUEST_BODY_BYTES) errors[`${key}.body`] = 'Keep the body to 64 KB or less.';
        } catch {
          errors[`${key}.body`] = 'The body must be valid JSON.';
        }
      }
    }
  }

  wholeNumber(draft.virtualUsers, 1, LIMITS.MAX_VIRTUAL_USERS, errors, 'virtualUsers', 'the number of virtual users');
  wholeNumber(draft.durationSeconds, 5, LIMITS.MAX_DURATION_SECONDS, errors, 'durationSeconds', 'a duration');
  wholeNumber(draft.maxRequestsPerSecond, 1, LIMITS.MAX_REQUESTS_PER_SECOND, errors, 'maxRequestsPerSecond', 'a rate limit');
  wholeNumber(draft.requestTimeoutMs, LIMITS.MIN_REQUEST_TIMEOUT_MS, LIMITS.MAX_REQUEST_TIMEOUT_MS, errors, 'requestTimeoutMs', 'a timeout');
  wholeNumber(draft.p95LatencyMs, 1, 60_000, errors, 'p95LatencyMs', 'a p95 budget');
  if (draft.p99LatencyMs.trim()) {
    wholeNumber(draft.p99LatencyMs, 1, 120_000, errors, 'p99LatencyMs', 'a p99 budget');
    if (!errors.p99LatencyMs && !errors.p95LatencyMs && Number(draft.p99LatencyMs) < Number(draft.p95LatencyMs)) {
      errors.p99LatencyMs = 'The p99 budget cannot be lower than the p95 budget.';
    }
  }
  const errorBudget = Number(draft.maxErrorRatePercent);
  if (!draft.maxErrorRatePercent.trim()) errors.maxErrorRatePercent = 'Enter the highest error rate you accept.';
  else if (!Number.isFinite(errorBudget) || errorBudget < 0 || errorBudget > 100) errors.maxErrorRatePercent = 'Use a percentage from 0 to 100.';
  if (draft.minRequestsPerSecond.trim()) {
    const minimum = Number(draft.minRequestsPerSecond);
    if (!Number.isFinite(minimum) || minimum < 0) errors.minRequestsPerSecond = 'Use a number of 0 or more.';
    else if (!errors.maxRequestsPerSecond && minimum > Number(draft.maxRequestsPerSecond)) {
      errors.minRequestsPerSecond = `This can never pass: the rate limit is ${draft.maxRequestsPerSecond} req/s.`;
    }
  }
  return errors;
}

export function stepOf(key: string) {
  if (key === 'name' || key === 'targetBaseUrl' || key === 'authorized') return 0;
  if (key === 'requests' || key.startsWith('req.')) return 1;
  return 2;
}

export function toPayload(draft: Draft) {
  return {
    name: draft.name.trim(),
    targetBaseUrl: normaliseTargetUrl(draft.targetBaseUrl) ?? draft.targetBaseUrl.trim(),
    environment: draft.environment,
    durationSeconds: Number(draft.durationSeconds),
    virtualUsers: Number(draft.virtualUsers),
    maxRequestsPerSecond: Number(draft.maxRequestsPerSecond),
    requestTimeoutMs: Number(draft.requestTimeoutMs),
    requests: draft.requests.map((request, index) => ({
      id: request.id,
      name: request.name.trim() || `Request ${index + 1}`,
      method: request.method,
      path: request.path.trim(),
      headers: parsePairs(request.headers).record ?? undefined,
      query: parsePairs(request.query).record ?? undefined,
      body: request.body.trim() ? (JSON.parse(request.body) as unknown) : undefined,
      enabled: request.enabled,
    })),
    thresholds: {
      p95LatencyMs: Number(draft.p95LatencyMs),
      ...(draft.p99LatencyMs.trim() ? { p99LatencyMs: Number(draft.p99LatencyMs) } : {}),
      maxErrorRatePercent: Number(draft.maxErrorRatePercent),
      ...(draft.minRequestsPerSecond.trim() ? { minRequestsPerSecond: Number(draft.minRequestsPerSecond) } : {}),
    },
  };
}
