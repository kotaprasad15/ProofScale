import type { ScoreBreakdown, TestPlan, TestRunResult } from '@proofscale/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Copy, Download, Link2, Printer, Flag } from 'lucide-react';
import { useMemo, useState } from 'react';
import { errorMessage, fmtDateTime, fmtMs, fmtPct, fmtRps, fmtSigned, fmtTime, isNum } from '../../lib/format';
import { Link } from '../../lib/router';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { LoadingBlock, Notice } from '../../ui/Feedback';
import { SelectField } from '../../ui/Field';
import { testExecApi } from '../../utils/api';
import { trpc } from '../../utils/trpc';
import { Certificate, type CertificateData } from '../components/Certificate';
import { trackShare } from '../shareState';
import { useCan, useWorkspace } from '../context';
import { errorClasses, telemetryFromResult } from '../data';

function download(name: string, type: string, text: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parseJson<T>(value: unknown): T | null {
  if (typeof value !== 'string' || !value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

interface PolicySnapshot {
  result?: string;
  policyName?: string;
  rules?: Array<{ name?: string; rule?: string; passed?: boolean; result?: string; message?: string; actual?: unknown; expected?: unknown }>;
  baselineComparison?: {
    baselineRunId?: string | null;
    regressionStatus?: string;
    scoreDelta?: number;
    p95DeltaMs?: number;
    throughputDeltaRps?: number;
    errorRateDeltaPercent?: number;
  } | null;
}

export function thresholdRows(result: TestRunResult | null | undefined) {
  if (!result?.thresholdResults) return [];
  const rows: CertificateData['thresholds'] = [
    { label: 'p95 latency', ...result.thresholdResults.p95Latency, format: fmtMs },
  ];
  if (result.thresholdResults.p99Latency) rows.push({ label: 'p99 latency', ...result.thresholdResults.p99Latency, format: fmtMs });
  rows.push({ label: 'Error rate', ...result.thresholdResults.errorRate, format: (value: number) => fmtPct(value) });
  rows.push({ label: 'Throughput (minimum)', ...result.thresholdResults.requestsPerSecond, format: fmtRps });
  return rows;
}

function ShareDialog({ runId, open, onClose }: { runId: string; open: boolean; onClose: () => void }) {
  const [days, setDays] = useState('7');
  const [link, setLink] = useState<{ url: string; id: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = trpc.reports.createShareLink.useMutation();
  const revoke = trpc.reports.revokeShareLink.useMutation();

  const close = () => {
    setCopied(false);
    setError(null);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Share this report"
      description="Anyone with the link can read the report without signing in. The target's query string is never shown."
      actions={
        link ? (
          <>
            <Button
              variant="quiet-danger"
              disabled={revoke.isPending}
              onClick={async () => {
                setError(null);
                try {
                  await revoke.mutateAsync({ shareId: link.id });
                  trackShare({ runId, id: link.id, expiresAt: link.expiresAt, revokedAt: new Date().toISOString() });
                  setLink(null);
                } catch (err) {
                  setError(errorMessage(err, 'Could not turn off the link.'));
                }
              }}
            >
              Turn off link
            </Button>
            <Button variant="primary" onClick={close}>
              Done
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={create.isPending}
              onClick={async () => {
                setError(null);
                try {
                  const result = await create.mutateAsync({ runId, expiresInDays: Number(days) });
                  const url = `${window.location.origin}/share/${result.rawToken}`;
                  setLink({ url, id: result.shareId, expiresAt: result.expiresAt });
                  trackShare({ runId, id: result.shareId, expiresAt: result.expiresAt });
                } catch (err) {
                  setError(errorMessage(err, 'Could not create a share link.'));
                }
              }}
            >
              {create.isPending ? 'Creating link…' : 'Create link'}
            </Button>
          </>
        )
      }
    >
      {error && <Notice tone="bad">{error}</Notice>}
      {link ? (
        <div className="share-link">
          <label className="field__label" htmlFor="share-url">
            Read-only link
          </label>
          <div className="share-link__row">
            <input id="share-url" className="input input--mono" readOnly value={link.url} onFocus={event => event.currentTarget.select()} />
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link.url);
                  setCopied(true);
                } catch {
                  setError('Copying failed. Select the link and copy it yourself.');
                }
              }}
            >
              <Copy size={15} aria-hidden="true" />
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <p className="field__hint">Expires {fmtDateTime(link.expiresAt)}. This is the only time the full link is shown.</p>
        </div>
      ) : (
        <SelectField label="Link expires after" value={days} onChange={event => setDays(event.target.value)}>
          <option value="1">1 day</option>
          <option value="7">7 days</option>
          <option value="30">30 days</option>
          <option value="90">90 days</option>
        </SelectField>
      )}
    </Dialog>
  );
}

export function Report({ runId }: { runId: string }) {
  const workspace = useWorkspace();
  const can = useCan();
  const reportQuery = trpc.reports.getReportByRunId.useQuery({ runId });
  const timelineQuery = trpc.runs.getTimeline.useQuery({ runId });
  const execQuery = useQuery({ queryKey: ['exec-run', runId], queryFn: () => testExecApi.getRun(runId), retry: false });
  const exportMarkdown = trpc.reports.exportMarkdown.useQuery({ runId }, { enabled: false });
  const exportJson = trpc.reports.exportJson.useQuery({ runId }, { enabled: false });
  const promote = trpc.baselines.promote.useMutation();
  const [shareOpen, setShareOpen] = useState(false);
  const [baselineOpen, setBaselineOpen] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);

  const data = useMemo<CertificateData | null>(() => {
    const report = reportQuery.data;
    if (!report) return null;
    const { run, plan, target, findings } = report;
    const result = execQuery.data?.result ?? null;
    const envelope = (execQuery.data?.envelope ?? null) as TestPlan | null;
    const legacyLoad = (plan?.loadProfile ?? null) as { virtualUsers?: number; durationSeconds?: number; timeoutMs?: number } | null;
    const legacyThresholds = (plan?.thresholds ?? null) as { maxP95Ms?: number } | null;
    const summary = (run.summaryMetrics ?? null) as null | {
      totalRequests?: number;
      failedRequests?: number;
      errorRate?: number;
      throughputRps?: number;
      p50Ms?: number;
      p95Ms?: number;
      p99Ms?: number;
    };
    const breakdown = (run.scoreBreakdown ?? null) as ScoreBreakdown | null;
    return {
      runId: run.id,
      title: envelope?.name || plan?.name || 'Readiness report',
      project: workspace.projectName,
      target: result?.targetBaseUrl || envelope?.targetBaseUrl || (run as { targetBaseUrl?: string }).targetBaseUrl || target?.baseUrl || '—',
      environment: envelope?.environment || target?.environment || result?.environment,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      score: run.score ?? null,
      label: run.readinessLabel,
      confidence: run.confidence,
      scoringVersion: breakdown?.scoringVersion,
      envelope: envelope
        ? {
            virtualUsers: envelope.virtualUsers,
            durationSeconds: envelope.durationSeconds,
            maxRequestsPerSecond: envelope.maxRequestsPerSecond,
            requestTimeoutMs: envelope.requestTimeoutMs,
            requests: envelope.requests,
          }
        : legacyLoad
          ? { virtualUsers: legacyLoad.virtualUsers, durationSeconds: legacyLoad.durationSeconds, requestTimeoutMs: legacyLoad.timeoutMs }
          : null,
      metrics: {
        totalRequests: result?.totalRequests ?? summary?.totalRequests,
        failedRequests: result?.failedRequests ?? summary?.failedRequests,
        errorRatePercent: result?.errorRatePercent ?? (isNum(summary?.errorRate) ? summary!.errorRate! * 100 : null),
        rps: result?.requestsPerSecond ?? summary?.throughputRps,
        p50: result?.p50LatencyMs ?? summary?.p50Ms,
        p95: result?.p95LatencyMs ?? summary?.p95Ms,
        p99: result?.p99LatencyMs ?? summary?.p99Ms,
      },
      thresholds: thresholdRows(result),
      categories: breakdown?.categories,
      criticalFailures: breakdown?.criticalFailures,
      findings: findings ?? [],
      limitations: breakdown?.limitations,
      telemetry: telemetryFromResult(result),
      p95Budget: envelope?.thresholds?.p95LatencyMs ?? legacyThresholds?.maxP95Ms ?? null,
      errorClasses: errorClasses(result),
      sample: workspace.isDemo,
    };
  }, [reportQuery.data, execQuery.data, workspace.projectName, workspace.isDemo]);

  if (reportQuery.isLoading) return <LoadingBlock label="Loading the report" />;

  if (reportQuery.isError || !data) {
    return (
      <div className="page">
        <Link to="/reports" className="back-link">
          <ArrowLeft size={15} aria-hidden="true" /> All reports
        </Link>
        <Notice tone="bad" title="This report couldn't be opened.">
          {reportQuery.error?.message || 'It may have been removed, or it belongs to a workspace you are not part of.'}
        </Notice>
      </div>
    );
  }

  const run = reportQuery.data!.run;
  const policy = parseJson<PolicySnapshot>((run as { policySnapshotJson?: string | null }).policySnapshotJson);
  const comparison = policy?.baselineComparison;
  const events = timelineQuery.data?.items ?? [];

  const exportFile = async (kind: 'md' | 'json') => {
    setNotice(null);
    try {
      if (kind === 'md') {
        const res = await exportMarkdown.refetch();
        if (res.error) throw res.error;
        if (res.data?.markdown) download(`ratecap-report-${run.id}.md`, 'text/markdown', res.data.markdown);
      } else {
        const res = await exportJson.refetch();
        if (res.error) throw res.error;
        if (res.data?.json) download(`ratecap-report-${run.id}.json`, 'application/json', res.data.json);
      }
    } catch (err) {
      setNotice({ tone: 'bad', text: errorMessage(err, 'The export failed. Try again.') });
    }
  };

  return (
    <div className="page report-page">
      <div className="report-actions">
        <Link to="/reports" className="back-link">
          <ArrowLeft size={15} aria-hidden="true" /> All reports
        </Link>
        <div className="report-actions__buttons">
          {can('shareReports') && (
            <Button variant="primary" onClick={() => setShareOpen(true)}>
              <Link2 size={16} aria-hidden="true" />
              Share link
            </Button>
          )}
          <Button onClick={() => void exportFile('md')}>
            <Download size={16} aria-hidden="true" />
            Markdown
          </Button>
          <Button onClick={() => void exportFile('json')}>
            <Download size={16} aria-hidden="true" />
            JSON
          </Button>
          <Button onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" />
            Print or save PDF
          </Button>
          {can('editTestPlans') && run.status === 'completed' && (
            <Button variant="ghost" onClick={() => setBaselineOpen(true)}>
              <Flag size={16} aria-hidden="true" />
              Make baseline
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}

      <div className="theme-pad cert-sheet">
        <Certificate data={data}>
          {comparison?.baselineRunId && (
            <section className="cert__section">
              <h2>Compared with the baseline</h2>
              <p className="cert__lede">
                Baseline run <span className="mono">{comparison.baselineRunId}</span>. Result: {comparison.regressionStatus ?? 'unchanged'}.
              </p>
              <dl className="figures">
                <div className="figure">
                  <dt>Score</dt>
                  <dd>{fmtSigned(comparison.scoreDelta)}</dd>
                </div>
                <div className="figure">
                  <dt>p95 latency</dt>
                  <dd>{fmtSigned(comparison.p95DeltaMs, ' ms')}</dd>
                </div>
                <div className="figure">
                  <dt>Throughput</dt>
                  <dd>{fmtSigned(comparison.throughputDeltaRps, ' req/s')}</dd>
                </div>
                <div className="figure">
                  <dt>Error rate</dt>
                  <dd>{fmtSigned(comparison.errorRateDeltaPercent, '%')}</dd>
                </div>
              </dl>
            </section>
          )}
          {policy?.rules?.length ? (
            <section className="cert__section">
              <h2>Readiness policy: {policy.result ?? 'not evaluated'}</h2>
              <ul className="policy-rules">
                {policy.rules.map((rule, index) => (
                  <li key={index}>
                    <span className={`stamp ${rule.passed === false || rule.result === 'fail' ? 'stamp--investigate' : 'stamp--conditional'}`}>
                      <span>{rule.passed === false || rule.result === 'fail' ? 'Failed' : 'Passed'}</span>
                    </span>
                    <span>{rule.message || rule.name || rule.rule}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {events.length > 0 && (
            <section className="cert__section">
              <h2>Run timeline</h2>
              <ol className="timeline">
                {events.map(event => (
                  <li key={event.id}>
                    <span className="mono timeline__time">{fmtTime(event.timestamp)}</span>
                    <span>{event.message || event.eventType}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </Certificate>
      </div>

      <ShareDialog runId={run.id} open={shareOpen} onClose={() => setShareOpen(false)} />

      <Dialog
        open={baselineOpen}
        onClose={() => setBaselineOpen(false)}
        title="Make this run the baseline?"
        description="Future runs of this plan will be compared with this one. The previous baseline stops being used."
        actions={
          <>
            <Button variant="ghost" onClick={() => setBaselineOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={promote.isPending}
              onClick={async () => {
                try {
                  await promote.mutateAsync({ runId: run.id });
                  setNotice({ tone: 'ok', text: 'This run is now the baseline for its plan.' });
                } catch (err) {
                  setNotice({ tone: 'bad', text: errorMessage(err, 'Could not set the baseline.') });
                } finally {
                  setBaselineOpen(false);
                }
              }}
            >
              Make baseline
            </Button>
          </>
        }
      />
    </div>
  );
}
