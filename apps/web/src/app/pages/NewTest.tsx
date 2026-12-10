import { validateTargetUrl, type PlanEnvironment, type TestPlan, type TestRequestMethod } from '@proofscale/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { errorMessage, fmtInt, fmtMs, fmtPct, fmtSeconds, hostOf } from '../../lib/format';
import { clearPendingTarget, normaliseTargetUrl, peekPendingTarget } from '../../lib/pendingTarget';
import { HARD_CAP_ERROR_RATE_PERCENT, HARD_CAP_SCORE, LIMITS, PRESETS, presetByKey } from '../../lib/readiness';
import { Link, useRouter } from '../../lib/router';
import { Button, IconButton } from '../../ui/Button';
import { LoadingBlock, Notice } from '../../ui/Feedback';
import { Checkbox, Choice, SelectField, Switch, TextAreaField, TextField } from '../../ui/Field';
import { testExecApi } from '../../utils/api';
import { trpc } from '../../utils/trpc';
import { ProductionDialog } from '../components/ProductionDialog';
import { useCan, useWorkspace } from '../context';
import { useRefreshExec, useTargets } from '../data';

const METHODS: TestRequestMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const BODY_METHODS = new Set<TestRequestMethod>(['POST', 'PUT', 'PATCH']);
/** Mirrors the server's list: transport headers and anything that carries credentials. */
const BLOCKED_HEADERS = new Set([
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
const SECRET_VALUES = [/^bearer\s+/i, /^basic\s+/i, /^token\s+/i, /sk-[a-z0-9]{8,}/i, /ghp_[a-z0-9]{20,}/i];

const STEPS = ['Target', 'Requests', 'Load', 'Review'] as const;

interface RequestDraft {
  id: string;
  name: string;
  method: TestRequestMethod;
  path: string;
  query: string;
  headers: string;
  body: string;
  enabled: boolean;
}

interface Draft {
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

type Errors = Record<string, string>;

function requestId() {
  return `req_${Math.random().toString(36).slice(2, 10)}`;
}

function newRequest(index: number): RequestDraft {
  return { id: requestId(), name: index === 0 ? 'First request' : `Request ${index + 1}`, method: 'GET', path: '/', query: '', headers: '', body: '', enabled: true };
}

const DEFAULT_PRESET = presetByKey('baseline') ?? PRESETS[0];

function initialDraft(target: string | null): Draft {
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

function draftFromPlan(plan: TestPlan): Draft {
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
function parsePairs(text: string): { record: Record<string, string> | null; error: string | null } {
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

function wholeNumber(value: string, min: number, max: number, errors: Errors, key: string, what: string) {
  const text = value.trim();
  const number = Number(text);
  if (!text) errors[key] = `Enter ${what}.`;
  else if (!Number.isInteger(number)) errors[key] = 'Use a whole number.';
  else if (number < min || number > max) errors[key] = `Use ${fmtInt(min)} to ${fmtInt(max)}.`;
}

function validate(draft: Draft, needsAuthorization: boolean): Errors {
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

function stepOf(key: string) {
  if (key === 'name' || key === 'targetBaseUrl' || key === 'authorized') return 0;
  if (key === 'requests' || key.startsWith('req.')) return 1;
  return 2;
}

function toPayload(draft: Draft) {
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

function Stepper({ step, reached, onSelect }: { step: number; reached: number; onSelect: (step: number) => void }) {
  return (
    <ol className="stepper" aria-label="Steps">
      {STEPS.map((label, index) => {
        const state = index === step ? 'current' : index < step || index <= reached ? 'open' : 'locked';
        return (
          <li key={label} className={`stepper__item is-${state}`}>
            {state === 'locked' ? (
              <span className="stepper__label">
                <span className="stepper__num mono" aria-hidden="true">
                  {index + 1}
                </span>
                {label}
              </span>
            ) : (
              <button type="button" className="stepper__label" aria-current={state === 'current' ? 'step' : undefined} onClick={() => onSelect(index)}>
                <span className="stepper__num mono" aria-hidden="true">
                  {index + 1}
                </span>
                {label}
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Envelope({ draft }: { draft: Draft }) {
  const url = normaliseTargetUrl(draft.targetBaseUrl);
  const enabled = draft.requests.filter(request => request.enabled).length;
  const rate = Number(draft.maxRequestsPerSecond);
  const duration = Number(draft.durationSeconds);
  const ceiling = Number.isFinite(rate) && Number.isFinite(duration) && rate > 0 && duration > 0 ? rate * duration : null;
  return (
    <aside className="panel envelope" aria-labelledby="envelope-title">
      <div className="panel__head">
        <h2 id="envelope-title">Test envelope</h2>
      </div>
      <dl className="kv envelope__kv">
        <dt>Target</dt>
        <dd className="url">{url ? hostOf(url) : 'Not set'}</dd>
        <dt>Environment</dt>
        <dd>
          <span className={`tag${draft.environment === 'production' ? ' tag--prod' : ''}`}>{draft.environment}</span>
        </dd>
        <dt>Requests</dt>
        <dd className="mono">
          {enabled} on{draft.requests.length > enabled ? `, ${draft.requests.length - enabled} off` : ''}
        </dd>
        <dt>Virtual users</dt>
        <dd className="mono">{draft.virtualUsers || '—'}</dd>
        <dt>Duration</dt>
        <dd className="mono">{Number(draft.durationSeconds) ? fmtSeconds(Number(draft.durationSeconds)) : '—'}</dd>
        <dt>Rate limit</dt>
        <dd className="mono">{draft.maxRequestsPerSecond ? `${draft.maxRequestsPerSecond} req/s` : '—'}</dd>
        <dt>Most requests possible</dt>
        <dd className="mono">{ceiling ? fmtInt(ceiling) : '—'}</dd>
        <dt>p95 budget</dt>
        <dd className="mono">{draft.p95LatencyMs ? fmtMs(Number(draft.p95LatencyMs)) : '—'}</dd>
        <dt>Error budget</dt>
        <dd className="mono">{draft.maxErrorRatePercent ? fmtPct(Number(draft.maxErrorRatePercent)) : '—'}</dd>
      </dl>
      <p className="envelope__note">The server checks every value again before a run starts.</p>
    </aside>
  );
}

function RequestEditor({
  request,
  index,
  count,
  errors,
  onChange,
  onMove,
  onRemove,
}: {
  request: RequestDraft;
  index: number;
  count: number;
  errors: Errors;
  onChange: (patch: Partial<RequestDraft>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const key = `req.${request.id}`;
  const hiddenError = !!(errors[`${key}.query`] || errors[`${key}.headers`] || errors[`${key}.body`]);
  const hasExtras = !!(request.query.trim() || request.headers.trim() || request.body.trim());
  const [open, setOpen] = useState(hasExtras);
  const expanded = open || hiddenError;
  return (
    <fieldset className={`req${request.enabled ? '' : ' is-off'}`}>
      <legend className="sr-only">Request {index + 1}</legend>
      <div className="req__top">
        <span className="req__index mono" aria-hidden="true">
          {index + 1}
        </span>
        <SelectField
          label="Method"
          className="req__method"
          value={request.method}
          onChange={event => onChange({ method: event.target.value as TestRequestMethod })}
        >
          {METHODS.map(method => (
            <option key={method}>{method}</option>
          ))}
        </SelectField>
        <TextField
          label="Path"
          className="req__path"
          mono
          value={request.path}
          placeholder="/health"
          spellCheck={false}
          autoCapitalize="off"
          error={errors[`${key}.path`]}
          onChange={event => onChange({ path: event.target.value })}
        />
        <div className="req__tools">
          <Switch label="Include" checked={request.enabled} onChange={event => onChange({ enabled: event.target.checked })} />
          <IconButton label={`Move request ${index + 1} up`} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp size={16} />
          </IconButton>
          <IconButton label={`Move request ${index + 1} down`} disabled={index === count - 1} onClick={() => onMove(1)}>
            <ArrowDown size={16} />
          </IconButton>
          <IconButton label={`Remove request ${index + 1}`} disabled={count === 1} onClick={onRemove}>
            <Trash2 size={16} />
          </IconButton>
        </div>
      </div>
      <TextField label="Name" value={request.name} error={errors[`${key}.name`]} onChange={event => onChange({ name: event.target.value })} />
      <button type="button" className="req__more" aria-expanded={expanded} onClick={() => setOpen(!expanded)}>
        {expanded ? 'Hide query, headers and body' : hasExtras ? 'Show query, headers and body' : 'Add query, headers or a body'}
      </button>
      {expanded && (
        <div className="req__extras">
          <TextAreaField
            label="Query parameters"
            optional
            mono
            rows={3}
            value={request.query}
            placeholder={'page=1\nlimit=20'}
            hint="One per line, as name=value."
            error={errors[`${key}.query`]}
            onChange={event => onChange({ query: event.target.value })}
          />
          <TextAreaField
            label="Headers"
            optional
            mono
            rows={3}
            value={request.headers}
            placeholder={'Accept: application/json'}
            hint="One per line, as Name: value. Authorization and Cookie are not allowed."
            error={errors[`${key}.headers`]}
            onChange={event => onChange({ headers: event.target.value })}
          />
          <TextAreaField
            label="JSON body"
            optional
            mono
            rows={4}
            value={request.body}
            placeholder={'{ "sku": "A-100", "quantity": 1 }'}
            hint="POST, PUT and PATCH only. Up to 64 KB."
            error={errors[`${key}.body`]}
            onChange={event => onChange({ body: event.target.value })}
          />
        </div>
      )}
    </fieldset>
  );
}

function ReviewSection({ title, step, onEdit, children }: { title: string; step: number; onEdit: (step: number) => void; children: ReactNode }) {
  return (
    <section className="review__section">
      <div className="review__head">
        <h3>{title}</h3>
        <Button size="sm" variant="ghost" onClick={() => onEdit(step)}>
          Edit
        </Button>
      </div>
      {children}
    </section>
  );
}

export function NewTest({ params }: { params: Record<string, string> }) {
  const { projectId, isDemo } = useWorkspace();
  const can = useCan();
  const { navigate } = useRouter();
  const refresh = useRefreshExec(projectId);
  const targets = useTargets(projectId);
  const killSwitch = trpc.system.killSwitchStatus.useQuery(undefined, { refetchInterval: 30_000 });
  const editingId = params.planId ?? null;
  const planQuery = useQuery({
    queryKey: ['exec-plan', editingId],
    queryFn: async () => (await testExecApi.getPlan(editingId!)).plan,
    enabled: !!editingId,
    retry: false,
  });

  const [draft, setDraft] = useState<Draft>(() => initialDraft(editingId ? null : peekPendingTarget()));
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState<null | 'save' | 'run'>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedPlan, setSavedPlan] = useState<TestPlan | null>(null);
  const [production, setProduction] = useState<TestPlan | null>(null);
  const loaded = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!editingId) clearPendingTarget();
  }, [editingId]);

  useEffect(() => {
    if (planQuery.data && !loaded.current) {
      loaded.current = true;
      setDraft(draftFromPlan(planQuery.data));
      setSavedPlan(planQuery.data);
      setReached(STEPS.length - 1);
    }
  }, [planQuery.data]);

  const update = (patch: Partial<Draft>) => setDraft(current => ({ ...current, ...patch }));
  const updateLoad = (patch: Partial<Draft>) => update({ ...patch, preset: null });
  const updateRequest = (id: string, patch: Partial<RequestDraft>) =>
    update({ requests: draft.requests.map(request => (request.id === id ? { ...request, ...patch } : request)) });

  const needsAuthorization = !editingId;
  const liveErrors = useMemo(() => validate(draft, needsAuthorization), [draft, needsAuthorization]);
  const shown = (key: string) => errors[key] && liveErrors[key];

  const goTo = (next: number) => {
    setStep(next);
    setReached(current => Math.max(current, next));
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  const focusFirstError = () =>
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLElement>('.builder [aria-invalid="true"], .builder .field__error');
      if (field?.matches('[aria-invalid="true"]')) field.focus();
      else field?.scrollIntoView({ block: 'center' });
    });

  const next = () => {
    const current = Object.keys(liveErrors).filter(key => stepOf(key) === step);
    if (current.length) {
      setErrors(liveErrors);
      focusFirstError();
      return;
    }
    goTo(step + 1);
  };

  const ensureValid = () => {
    const keys = Object.keys(liveErrors);
    if (!keys.length) return true;
    setErrors(liveErrors);
    const first = Math.min(...keys.map(stepOf));
    setStep(first);
    focusFirstError();
    return false;
  };

  const save = async (): Promise<TestPlan | null> => {
    if (!ensureValid()) return null;
    setFormError(null);
    const payload = toPayload(draft);
    try {
      const { plan } = editingId || savedPlan
        ? await testExecApi.updatePlan((editingId ?? savedPlan?.id)!, payload)
        : await testExecApi.createPlan({ projectId, ...payload });
      setSavedPlan(plan);
      refresh();
      return plan;
    } catch (err) {
      setFormError(errorMessage(err, 'The plan could not be saved.'));
      return null;
    }
  };

  const saveDraft = async () => {
    setBusy('save');
    const plan = await save();
    setBusy(null);
    if (plan) navigate(`/plans?saved=${encodeURIComponent(plan.id)}`);
  };

  const start = async (plan: TestPlan, confirmProduction: boolean) => {
    setBusy('run');
    try {
      const { runId } = await testExecApi.startRun(plan.id, confirmProduction);
      setProduction(null);
      refresh();
      navigate(`/runs?runId=${encodeURIComponent(runId)}`);
    } catch (err) {
      setProduction(null);
      setFormError(`Saved and approved, but the run did not start: ${errorMessage(err, 'unknown error')}`);
    } finally {
      setBusy(null);
    }
  };

  const approveAndRun = async () => {
    setBusy('run');
    let plan = await save();
    if (!plan) {
      setBusy(null);
      return;
    }
    try {
      if (plan.status !== 'approved') plan = (await testExecApi.approvePlan(plan.id)).plan;
      setSavedPlan(plan);
      refresh();
    } catch (err) {
      setFormError(`Saved as a draft, but approval failed: ${errorMessage(err, 'unknown error')}`);
      setBusy(null);
      return;
    }
    if (plan.environment === 'production') {
      setBusy(null);
      setProduction(plan);
      return;
    }
    await start(plan, false);
  };

  if (!can('editTestPlans')) {
    return (
      <div className="page">
        <header className="page-head">
          <div>
            <h1>New test</h1>
          </div>
        </header>
        <Notice
          title="Your role can run approved plans but not create them."
          actions={
            <Link to="/runs" className="btn btn--sm">
              Go to Runs
            </Link>
          }
        >
          Ask a project owner or editor to create or change a plan.
        </Notice>
      </div>
    );
  }

  if (editingId && planQuery.isLoading) return <LoadingBlock label="Loading the plan" />;
  if (editingId && planQuery.isError) {
    return (
      <div className="page">
        <Link to="/plans" className="back-link">
          <ArrowLeft size={15} aria-hidden="true" /> Plans
        </Link>
        <Notice tone="bad" title="This plan could not be opened.">
          {errorMessage(planQuery.error, 'It may have been archived or removed.')}
        </Notice>
      </div>
    );
  }

  const halted = !!killSwitch.data?.enabled;
  const knownTargets = (targets.data ?? []).map(target => target.baseUrl);
  const rate = Number(draft.maxRequestsPerSecond);
  const duration = Number(draft.durationSeconds);

  return (
    <div className="page builder">
      <header className="page-head">
        <div>
          <Link to="/plans" className="back-link">
            <ArrowLeft size={15} aria-hidden="true" /> Plans
          </Link>
          <h1>{editingId ? 'Edit test' : 'New test'}</h1>
          <p>Declare what to send and how hard. Nothing runs until the plan is approved and started.</p>
        </div>
      </header>

      {isDemo && <Notice>This is the read-only demo: you can fill in the form, but saving and running are switched off.</Notice>}
      {editingId && planQuery.data?.status === 'approved' && (
        <Notice>Saving changes returns this plan to draft, so it needs approving again before it can run.</Notice>
      )}

      <Stepper step={step} reached={reached} onSelect={goTo} />

      <div className="builder__grid">
        <div className="builder__main panel">
          <div className="builder__body">
            <h2 className="builder__title" ref={headingRef} tabIndex={-1}>
              <span className="mono">{step + 1}</span> {STEPS[step]}
            </h2>

            {step === 0 && (
              <div className="form-stack">
                <TextField
                  label="Plan name"
                  value={draft.name}
                  placeholder="Checkout API before release"
                  error={shown('name')}
                  onChange={event => update({ name: event.target.value })}
                />
                <TextField
                  label="Base address"
                  mono
                  value={draft.targetBaseUrl}
                  placeholder="https://api.example.com"
                  list="known-targets"
                  inputMode="url"
                  spellCheck={false}
                  autoCapitalize="off"
                  hint="Requests in the next step are sent to paths under this address. HTTPS is required for anything outside localhost."
                  error={shown('targetBaseUrl')}
                  onChange={event => update({ targetBaseUrl: event.target.value })}
                  onBlur={() => {
                    const url = normaliseTargetUrl(draft.targetBaseUrl);
                    if (url && url !== draft.targetBaseUrl) update({ targetBaseUrl: url });
                  }}
                />
                <datalist id="known-targets">
                  {knownTargets.map(url => (
                    <option key={url} value={url} />
                  ))}
                </datalist>
                <div className="field">
                  <span className="field__label" id="env-label">
                    Environment
                  </span>
                  <div className="choices choices--2" role="radiogroup" aria-labelledby="env-label">
                    <Choice
                      name="environment"
                      value="staging"
                      checked={draft.environment === 'staging'}
                      onChange={() => update({ environment: 'staging' })}
                      title="Staging"
                      description="A test copy of your service. Runs start straight away."
                    />
                    <Choice
                      name="environment"
                      value="production"
                      checked={draft.environment === 'production'}
                      onChange={() => update({ environment: 'production' })}
                      title="Production"
                      description="Live traffic shares the service. Every run asks for confirmation first."
                    />
                  </div>
                </div>
                {needsAuthorization && (
                  <div className="field">
                    <Checkbox
                      checked={draft.authorized}
                      onChange={event => update({ authorized: event.target.checked })}
                      label="I own this API or have written permission to load-test it"
                      description="Ratecap blocks private and reserved addresses, but it cannot check who owns a public one."
                      aria-invalid={shown('authorized') ? true : undefined}
                    />
                    {shown('authorized') && (
                      <p className="field__error" role="alert">
                        {errors.authorized}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {step === 1 && (
              <div className="form-stack">
                <p className="builder__lede">
                  Each virtual user sends the switched-on requests in order, then starts again, until time runs out. Up to {LIMITS.MAX_REQUESTS_PER_PLAN} requests.
                </p>
                {shown('requests') && (
                  <Notice tone="bad" live>
                    {errors.requests}
                  </Notice>
                )}
                {draft.requests.map((request, index) => (
                  <RequestEditor
                    key={request.id}
                    request={request}
                    index={index}
                    count={draft.requests.length}
                    errors={Object.fromEntries(Object.entries(errors).filter(([key]) => liveErrors[key]))}
                    onChange={patch => updateRequest(request.id, patch)}
                    onMove={direction => {
                      const list = [...draft.requests];
                      const target = index + direction;
                      [list[index], list[target]] = [list[target], list[index]];
                      update({ requests: list });
                    }}
                    onRemove={() => update({ requests: draft.requests.filter(item => item.id !== request.id) })}
                  />
                ))}
                <div>
                  <Button
                    disabled={draft.requests.length >= LIMITS.MAX_REQUESTS_PER_PLAN}
                    onClick={() => update({ requests: [...draft.requests, newRequest(draft.requests.length)] })}
                  >
                    <Plus size={16} aria-hidden="true" />
                    Add request
                  </Button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="form-stack">
                <div className="field">
                  <span className="field__label" id="preset-label">
                    Start from a preset
                  </span>
                  <div className="choices presets" role="radiogroup" aria-labelledby="preset-label">
                    {PRESETS.map(preset => (
                      <Choice
                        key={preset.key}
                        name="preset"
                        value={preset.key}
                        checked={draft.preset === preset.key}
                        onChange={() =>
                          update({
                            preset: preset.key,
                            virtualUsers: String(preset.virtualUsers),
                            durationSeconds: String(preset.durationSeconds),
                            requestTimeoutMs: String(preset.timeoutMs),
                            p95LatencyMs: String(preset.p95Ms),
                            p99LatencyMs: String(preset.p99Ms),
                            maxErrorRatePercent: String(preset.errorBudgetPercent),
                          })
                        }
                        title={
                          <>
                            {preset.name}
                            <span className="preset__spec mono">
                              {preset.virtualUsers} users · {fmtSeconds(preset.durationSeconds)}
                            </span>
                          </>
                        }
                        description={preset.description}
                      />
                    ))}
                  </div>
                  <p className="field__hint">{draft.preset ? 'Changing any number below switches to custom settings.' : 'Custom settings.'}</p>
                </div>

                <fieldset className="form-group">
                  <legend>Load</legend>
                  <p className="form-group__note">All virtual users start together and keep going for the whole duration.</p>
                  <div className="form-grid">
                    <TextField
                      label="Virtual users"
                      mono
                      inputMode="numeric"
                      value={draft.virtualUsers}
                      hint={`1 to ${LIMITS.MAX_VIRTUAL_USERS}`}
                      error={shown('virtualUsers')}
                      onChange={event => updateLoad({ virtualUsers: event.target.value })}
                    />
                    <TextField
                      label="Duration"
                      mono
                      inputMode="numeric"
                      addon="s"
                      value={draft.durationSeconds}
                      hint={`5 to ${LIMITS.MAX_DURATION_SECONDS} seconds`}
                      error={shown('durationSeconds')}
                      onChange={event => updateLoad({ durationSeconds: event.target.value })}
                    />
                    <TextField
                      label="Rate limit"
                      mono
                      inputMode="numeric"
                      addon="req/s"
                      value={draft.maxRequestsPerSecond}
                      hint={`1 to ${LIMITS.MAX_REQUESTS_PER_SECOND}. Shared by all users; never exceeded.`}
                      error={shown('maxRequestsPerSecond')}
                      onChange={event => update({ maxRequestsPerSecond: event.target.value })}
                    />
                    <TextField
                      label="Request timeout"
                      mono
                      inputMode="numeric"
                      addon="ms"
                      value={draft.requestTimeoutMs}
                      hint={`${fmtInt(LIMITS.MIN_REQUEST_TIMEOUT_MS)} to ${fmtInt(LIMITS.MAX_REQUEST_TIMEOUT_MS)} ms`}
                      error={shown('requestTimeoutMs')}
                      onChange={event => updateLoad({ requestTimeoutMs: event.target.value })}
                    />
                  </div>
                  {Number.isFinite(rate * duration) && rate > 0 && duration > 0 && (
                    <p className="form-group__note mono">
                      At most {fmtInt(rate * duration)} requests in total ({rate} req/s × {duration} s).
                    </p>
                  )}
                </fieldset>

                <fieldset className="form-group">
                  <legend>Pass limits</legend>
                  <p className="form-group__note">
                    The report checks the run against these. An error rate above {HARD_CAP_ERROR_RATE_PERCENT}% caps the score at {HARD_CAP_SCORE} whatever you set.
                  </p>
                  <div className="form-grid">
                    <TextField
                      label="p95 latency budget"
                      mono
                      inputMode="numeric"
                      addon="ms"
                      value={draft.p95LatencyMs}
                      hint="95% of requests should be faster than this."
                      error={shown('p95LatencyMs')}
                      onChange={event => updateLoad({ p95LatencyMs: event.target.value })}
                    />
                    <TextField
                      label="p99 latency budget"
                      optional
                      mono
                      inputMode="numeric"
                      addon="ms"
                      value={draft.p99LatencyMs}
                      error={shown('p99LatencyMs')}
                      onChange={event => updateLoad({ p99LatencyMs: event.target.value })}
                    />
                    <TextField
                      label="Highest error rate"
                      mono
                      inputMode="decimal"
                      addon="%"
                      value={draft.maxErrorRatePercent}
                      error={shown('maxErrorRatePercent')}
                      onChange={event => updateLoad({ maxErrorRatePercent: event.target.value })}
                    />
                    <TextField
                      label="Lowest throughput"
                      optional
                      mono
                      inputMode="decimal"
                      addon="req/s"
                      value={draft.minRequestsPerSecond}
                      error={shown('minRequestsPerSecond')}
                      onChange={event => update({ minRequestsPerSecond: event.target.value })}
                    />
                  </div>
                </fieldset>
              </div>
            )}

            {step === 3 && (
              <div className="review">
                {Object.keys(liveErrors).length > 0 && (
                  <Notice tone="bad" title="Some details still need attention.">
                    Fix the highlighted steps before saving.
                  </Notice>
                )}
                <ReviewSection title="Target" step={0} onEdit={goTo}>
                  <dl className="kv">
                    <dt>Name</dt>
                    <dd>{draft.name || '—'}</dd>
                    <dt>Address</dt>
                    <dd className="url">{normaliseTargetUrl(draft.targetBaseUrl) ?? (draft.targetBaseUrl || '—')}</dd>
                    <dt>Environment</dt>
                    <dd>
                      <span className={`tag${draft.environment === 'production' ? ' tag--prod' : ''}`}>{draft.environment}</span>
                    </dd>
                  </dl>
                </ReviewSection>
                <ReviewSection title={`Requests (${draft.requests.length})`} step={1} onEdit={goTo}>
                  <ol className="review__requests">
                    {draft.requests.map(request => (
                      <li key={request.id} className={request.enabled ? undefined : 'is-off'}>
                        <span className="mono review__method">{request.method}</span>
                        <span className="mono">{request.path}</span>
                        <span className="review__name">{request.name}</span>
                        {!request.enabled && <span className="tag">Off</span>}
                      </li>
                    ))}
                  </ol>
                </ReviewSection>
                <ReviewSection title="Load and limits" step={2} onEdit={goTo}>
                  <dl className="kv">
                    <dt>Virtual users</dt>
                    <dd className="mono">{draft.virtualUsers}</dd>
                    <dt>Duration</dt>
                    <dd className="mono">{fmtSeconds(Number(draft.durationSeconds))}</dd>
                    <dt>Rate limit</dt>
                    <dd className="mono">{draft.maxRequestsPerSecond} req/s</dd>
                    <dt>Timeout</dt>
                    <dd className="mono">{fmtMs(Number(draft.requestTimeoutMs))}</dd>
                    <dt>p95 budget</dt>
                    <dd className="mono">{fmtMs(Number(draft.p95LatencyMs))}</dd>
                    {draft.p99LatencyMs.trim() && (
                      <>
                        <dt>p99 budget</dt>
                        <dd className="mono">{fmtMs(Number(draft.p99LatencyMs))}</dd>
                      </>
                    )}
                    <dt>Highest error rate</dt>
                    <dd className="mono">{fmtPct(Number(draft.maxErrorRatePercent))}</dd>
                    {draft.minRequestsPerSecond.trim() && (
                      <>
                        <dt>Lowest throughput</dt>
                        <dd className="mono">{draft.minRequestsPerSecond} req/s</dd>
                      </>
                    )}
                  </dl>
                </ReviewSection>
                {halted && <Notice tone="bad">Testing is halted by the kill switch. You can save, but runs cannot start.</Notice>}
              </div>
            )}

            {formError && (
              <Notice tone="bad" onDismiss={() => setFormError(null)}>
                {formError}
              </Notice>
            )}
          </div>

          <div className="builder__foot">
            {step > 0 ? (
              <Button variant="ghost" onClick={() => goTo(step - 1)}>
                Back
              </Button>
            ) : (
              <span />
            )}
            <div className="builder__actions">
              <Button disabled={busy !== null || isDemo} onClick={() => void saveDraft()}>
                {busy === 'save' ? 'Saving…' : 'Save draft'}
              </Button>
              {step < STEPS.length - 1 ? (
                <Button variant="primary" onClick={next}>
                  Next: {STEPS[step + 1]}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  disabled={busy !== null || isDemo || halted || !can('createRuns')}
                  title={!can('createRuns') ? 'Your role cannot start runs' : undefined}
                  onClick={() => void approveAndRun()}
                >
                  {busy === 'run' ? 'Starting…' : 'Approve and run'}
                </Button>
              )}
            </div>
          </div>
        </div>

        <Envelope draft={draft} />
      </div>

      <ProductionDialog plan={production} starting={busy === 'run'} onClose={() => setProduction(null)} onConfirm={() => production && void start(production, true)} />
    </div>
  );
}
