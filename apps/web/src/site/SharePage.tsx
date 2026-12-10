import type { ScoreBreakdown } from '@proofscale/shared';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { useEffect } from 'react';
import { Certificate, type CertificateData } from '../app/components/Certificate';
import { telemetryFromResult } from '../app/data';
import { fmtMs, fmtPct, fmtRps, isNum } from '../lib/format';
import { Link } from '../lib/router';
import { BrandLogo, ThemeToggle } from '../ui/Brand';
import { Button } from '../ui/Button';
import { LoadingBlock } from '../ui/Feedback';
import './site.css';

/** The shape returned by the public procedure reports.getPublicReport. */
interface PublicReport {
  run: {
    id: string;
    status: string;
    score: number | null;
    readinessLabel: string | null;
    confidence: string | null;
    startedAt: string | null;
    finishedAt: string | null;
    summaryMetrics: Record<string, number | undefined> | null;
    scoreBreakdown: ScoreBreakdown | null;
  };
  plan: {
    name: string;
    profile?: string | null;
    scenarios: Array<{ name?: string; method: string; path: string }>;
    loadProfile: Record<string, number | undefined> | null;
    thresholds: Record<string, number | undefined> | null;
  };
  target: { baseUrl: string; environment: string };
  project: { name: string };
  findings: Array<{ severity?: string | null; title: string; evidence?: string | null; recommendation?: string | null }>;
  telemetry?: CertificateData['telemetry'];
}

class ShareError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

/**
 * Public reports are fetched without cookies or session headers: the link is the
 * only credential, and viewing one must never send the viewer's own session.
 */
async function fetchPublicReport(token: string): Promise<PublicReport> {
  const base = import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/trpc` : '/trpc';
  let response: Response;
  try {
    response = await fetch(`${base}/reports.getPublicReport?input=${encodeURIComponent(JSON.stringify({ token }))}`, {
      credentials: 'omit',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ShareError('The report server did not respond.', 'NETWORK');
  }
  const body = await response.json().catch(() => null);
  if (body?.result?.data) return body.result.data as PublicReport;
  const code = body?.error?.data?.code ?? (response.status === 404 ? 'NOT_FOUND' : 'UNKNOWN');
  throw new ShareError(body?.error?.message ?? 'The report could not be loaded.', code);
}

/** The sample report shown from the homepage. Built from the same sample data as the demo workspace. */
async function loadSample(): Promise<PublicReport> {
  const fixtures = await import('../demo/fixtures');
  const run = fixtures.runs[0];
  const plan = fixtures.plan;
  return {
    run: {
      id: run.id,
      status: run.status,
      score: run.score,
      readinessLabel: run.readinessLabel,
      confidence: run.confidence,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      summaryMetrics: run.summaryMetrics,
      scoreBreakdown: run.scoreBreakdown,
    },
    plan: {
      name: plan.name,
      scenarios: plan.requests.map(request => ({ name: request.name, method: request.method, path: request.path })),
      loadProfile: {
        virtualUsers: plan.virtualUsers,
        durationSeconds: plan.durationSeconds,
        timeoutMs: plan.requestTimeoutMs,
        maxRequestsPerSecond: plan.maxRequestsPerSecond,
      },
      thresholds: {
        maxP95Ms: plan.thresholds.p95LatencyMs,
        maxP99Ms: plan.thresholds.p99LatencyMs,
        maxErrorRate: plan.thresholds.maxErrorRatePercent !== undefined ? plan.thresholds.maxErrorRatePercent / 100 : undefined,
        minRps: plan.thresholds.minRequestsPerSecond,
      },
    },
    target: { baseUrl: fixtures.targets[0].baseUrl, environment: fixtures.targets[0].environment },
    project: { name: fixtures.project.name },
    findings: [
      {
        severity: 'info',
        title: 'Within the declared envelope',
        evidence: 'Sample p95 latency stays below the 500 ms budget.',
        recommendation: 'Run the same plan against your own authorized target before making a release decision.',
      },
    ],
    telemetry: telemetryFromResult(run.result),
  };
}

function num(value: unknown): number | undefined {
  return isNum(value) ? value : undefined;
}

function toCertificate(report: PublicReport, sample: boolean): CertificateData {
  const { run, plan, target, project, findings } = report;
  const load = plan.loadProfile ?? {};
  const limits = plan.thresholds ?? {};
  const summary = run.summaryMetrics ?? {};
  const breakdown = run.scoreBreakdown;

  const p95 = num(summary.p95Ms);
  const p99 = num(summary.p99Ms);
  const rps = num(summary.throughputRps);
  const errorRatePercent = isNum(summary.errorRate) ? summary.errorRate * 100 : undefined;
  const p95Limit = num(limits.maxP95Ms) ?? num(limits.p95LatencyMs);
  const p99Limit = num(limits.maxP99Ms) ?? num(limits.p99LatencyMs);
  const errorLimit = isNum(limits.maxErrorRate) ? limits.maxErrorRate * 100 : num(limits.maxErrorRatePercent);
  const minRps = num(limits.minRps) ?? num(limits.minRequestsPerSecond);

  const thresholds: NonNullable<CertificateData['thresholds']> = [];
  if (p95 !== undefined && p95Limit !== undefined) thresholds.push({ label: 'p95 latency', actual: p95, limit: p95Limit, passed: p95 <= p95Limit, format: fmtMs });
  if (p99 !== undefined && p99Limit !== undefined) thresholds.push({ label: 'p99 latency', actual: p99, limit: p99Limit, passed: p99 <= p99Limit, format: fmtMs });
  if (errorRatePercent !== undefined && errorLimit !== undefined) {
    thresholds.push({ label: 'Error rate', actual: errorRatePercent, limit: errorLimit, passed: errorRatePercent <= errorLimit, format: value => fmtPct(value) });
  }
  if (rps !== undefined && minRps !== undefined) thresholds.push({ label: 'Throughput (minimum)', actual: rps, limit: minRps, passed: rps >= minRps, format: fmtRps });

  return {
    runId: run.id,
    title: plan.name || 'Readiness report',
    project: project?.name,
    target: target?.baseUrl ?? '—',
    environment: target?.environment,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    score: run.score,
    label: run.readinessLabel,
    confidence: run.confidence,
    scoringVersion: breakdown?.scoringVersion,
    envelope: {
      virtualUsers: num(load.virtualUsers),
      durationSeconds: num(load.durationSeconds),
      maxRequestsPerSecond: num(load.maxRequestsPerSecond) ?? num(load.targetRps),
      requestTimeoutMs: num(load.timeoutMs) ?? num(load.requestTimeoutMs),
      requests: plan.scenarios,
    },
    metrics: {
      totalRequests: num(summary.totalRequests),
      failedRequests: num(summary.failedRequests),
      errorRatePercent,
      rps,
      p50: num(summary.p50Ms),
      p95,
      p99,
    },
    thresholds,
    categories: breakdown?.categories,
    criticalFailures: breakdown?.criticalFailures,
    findings,
    limitations: breakdown?.limitations,
    telemetry: report.telemetry,
    p95Budget: p95Limit ?? null,
    sample,
  };
}

function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
}

function ShareBar({ sample }: { sample: boolean }) {
  return (
    <div className="share-bar">
      <Link to="/" aria-label="Ratecap home">
        <BrandLogo height={24} />
      </Link>
      <p>{sample ? 'Sample report. Illustrative data: no traffic was sent.' : 'Read-only report. Anyone with this link can view it until it expires.'}</p>
      <div className="share-bar__actions">
        <ThemeToggle />
        <Button onClick={() => window.print()}>
          <Printer size={16} aria-hidden="true" />
          Print or save PDF
        </Button>
        {sample && (
          <Link to="/signup" className="btn btn--primary">
            Test your own API
          </Link>
        )}
      </div>
    </div>
  );
}

function LinkProblem({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const code = error instanceof ShareError ? error.code : 'UNKNOWN';
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  let title = 'This link does not open a report';
  let body = 'The address may be incomplete, or the report it pointed to has been removed.';
  if (code === 'FORBIDDEN' && message.includes('revoked')) {
    title = 'This link was turned off';
    body = 'Whoever shared this report has switched the link off, so it no longer opens.';
  } else if (code === 'FORBIDDEN' && message.includes('expired')) {
    title = 'This link has expired';
    body = 'Share links stop working after the time set when they were made, between 1 and 90 days.';
  } else if (code === 'NETWORK' || code === 'UNKNOWN' || code === 'INTERNAL_SERVER_ERROR') {
    title = 'We could not load this report';
    body = 'The report server did not answer. The link itself may still be fine.';
  }
  const retryable = code === 'NETWORK' || code === 'UNKNOWN' || code === 'INTERNAL_SERVER_ERROR';

  return (
    <main className="share-state" id="main">
      <div className="share-state__panel">
        <Link to="/" aria-label="Ratecap home">
          <BrandLogo height={26} />
        </Link>
        <h1>{title}</h1>
        <p>{body}</p>
        {!retryable && (
          <>
            <p>To get a working link, ask the person who sent it to:</p>
            <ol>
              <li>Open the report in their Ratecap workspace.</li>
              <li>Choose Share link and pick how long it should work.</li>
              <li>Send you the new address.</li>
            </ol>
          </>
        )}
        <div className="share-state__actions">
          {retryable && (
            <Button variant="primary" onClick={onRetry}>
              Try again
            </Button>
          )}
          <Link to="/share/sample" className="btn">
            See a sample report
          </Link>
          <Link to="/" className="btn btn--ghost">
            About Ratecap
          </Link>
        </div>
      </div>
    </main>
  );
}

export function SharePage({ token }: { token: string }) {
  const sample = token === 'sample';
  useNoIndex();
  const query = useQuery({
    queryKey: ['public-report', token],
    queryFn: () => (sample ? loadSample() : fetchPublicReport(token)),
    retry: false,
    staleTime: Infinity,
  });

  useEffect(() => {
    const previous = document.title;
    if (query.data) document.title = `${query.data.plan.name || 'Readiness report'} · Ratecap report`;
    return () => {
      document.title = previous;
    };
  }, [query.data]);

  if (query.isLoading) {
    return (
      <div className="share-page">
        <LoadingBlock label="Opening the report" />
      </div>
    );
  }
  if (query.isError || !query.data) {
    return (
      <div className="share-page">
        <LinkProblem error={query.error} onRetry={() => void query.refetch()} />
      </div>
    );
  }

  return (
    <div className="share-page">
      <ShareBar sample={sample} />
      <main id="main" className="share-sheet">
        <div className="theme-pad cert-sheet">
          <Certificate data={toCertificate(query.data, sample)} />
        </div>
      </main>
    </div>
  );
}
