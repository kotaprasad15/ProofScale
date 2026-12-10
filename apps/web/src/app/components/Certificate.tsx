import './certificate.css';
import type { ScoreBreakdown } from '@proofscale/shared';
import type { ReactNode } from 'react';
import { dash, fmtDateTime, fmtInt, fmtMs, fmtPct, fmtRps, fmtSeconds, isNum } from '../../lib/format';
import { verdictFor } from '../../lib/readiness';
import { RatecapMark } from '../../ui/Brand';
import { Verdict } from '../../ui/Feedback';
import { errorClassLabel, type TelemetryPoint } from '../data';
import { BandRuler, SignalBar } from './Charts';
import { RunPlate } from './RunPlate';

export interface CertificateData {
  runId: string;
  title: string;
  project?: string | null;
  target: string;
  environment?: string | null;
  startedAt?: string | Date | null;
  finishedAt?: string | Date | null;
  score: number | null;
  label?: string | null;
  confidence?: string | null;
  scoringVersion?: string | null;
  envelope?: {
    virtualUsers?: number | null;
    durationSeconds?: number | null;
    maxRequestsPerSecond?: number | null;
    requestTimeoutMs?: number | null;
    requests?: Array<{ method: string; path: string; name?: string; enabled?: boolean }>;
  } | null;
  metrics: {
    totalRequests?: number | null;
    failedRequests?: number | null;
    errorRatePercent?: number | null;
    rps?: number | null;
    p50?: number | null;
    p95?: number | null;
    p99?: number | null;
  };
  thresholds?: Array<{ label: string; actual: number; limit?: number; format: (value: number) => string; passed: boolean }>;
  categories?: ScoreBreakdown['categories'] | null;
  criticalFailures?: string[];
  findings?: Array<{ severity?: string | null; title: string; evidence?: string | null; recommendation?: string | null }>;
  limitations?: string[];
  telemetry?: TelemetryPoint[];
  p95Budget?: number | null;
  errorClasses?: Array<[string, number]>;
  sample?: boolean;
}

function LatencyBars({ p50, p95, p99, budget }: { p50?: number | null; p95?: number | null; p99?: number | null; budget?: number | null }) {
  const values = [
    { label: 'p50', value: p50, note: 'half of requests were faster' },
    { label: 'p95', value: p95, note: '95% of requests were faster' },
    { label: 'p99', value: p99, note: '99% of requests were faster' },
  ];
  const max = Math.max(isNum(budget) ? budget : 0, ...values.map(item => (isNum(item.value) ? item.value : 0)), 1) * 1.1;
  return (
    <div className="latency">
      {values.map(item => (
        <div className="latency__row" key={item.label}>
          <span className="latency__label mono">{item.label}</span>
          <span className="latency__track">
            <span className="latency__bar" style={{ width: `${isNum(item.value) ? (item.value / max) * 100 : 0}%` }} />
            {isNum(budget) && <span className="latency__budget" style={{ left: `${(budget / max) * 100}%` }} title={`p95 budget ${budget} ms`} />}
          </span>
          <span className="latency__value mono">{fmtMs(item.value)}</span>
          <span className="sr-only">{item.note}</span>
        </div>
      ))}
      {isNum(budget) && <p className="latency__legend">Dashed line: p95 budget of {fmtMs(budget)}.</p>}
    </div>
  );
}

export function Certificate({ data, children, headerExtra }: { data: CertificateData; children?: ReactNode; headerExtra?: ReactNode }) {
  const verdict = verdictFor(data.score);
  const envelope = data.envelope;
  const requests = envelope?.requests ?? [];
  const duration = envelope?.durationSeconds ?? (data.telemetry?.length ? data.telemetry[data.telemetry.length - 1].t + 1 : 60);

  return (
    <article className="cert" aria-labelledby="cert-title">
      <header className="cert__head">
        <div className="cert__issuer">
          <RatecapMark size={22} />
          <span>Ratecap readiness report</span>
          {data.sample && <span className="tag tag--accent">Sample data</span>}
        </div>
        <dl className="cert__ids">
          <div>
            <dt>Report</dt>
            <dd className="mono">{data.runId}</dd>
          </div>
          <div>
            <dt>Finished</dt>
            <dd>{fmtDateTime(data.finishedAt)}</dd>
          </div>
        </dl>
        <h1 id="cert-title" className="cert__title">
          {data.title}
        </h1>
        {data.project && <p className="cert__project">{data.project}</p>}
        {headerExtra}
      </header>

      <section className="cert__verdict" aria-label="Verdict">
        <div className="cert__score">
          <span className="cert__score-num mono">{isNum(data.score) ? data.score : dash}</span>
          <span className="cert__score-of">out of 100</span>
        </div>
        <div className="cert__verdict-text">
          <Verdict score={data.score} label={data.label} size="lg" />
          <p>{verdict.summary}</p>
          <p className="cert__meta">
            Confidence {data.confidence ?? 'not stated'}. Scored with {data.scoringVersion ?? 'mvp-1'}.
          </p>
        </div>
        <div className="cert__ruler">
          <BandRuler score={data.score} />
        </div>
        {!!data.criticalFailures?.length && (
          <div className="cert__critical" role="note">
            <strong>Capped at 49.</strong> {data.criticalFailures.join(' ')}
          </div>
        )}
      </section>

      <section className="cert__grid">
        <div className="cert__block">
          <h2>Declared test settings</h2>
          <dl className="kv cert__kv">
            <dt>Target</dt>
            <dd className="url">{data.target}</dd>
            <dt>Environment</dt>
            <dd>{data.environment ? <span className={`tag${data.environment === 'production' ? ' tag--prod' : ''}`}>{data.environment}</span> : dash}</dd>
            <dt>Virtual users</dt>
            <dd className="mono">{fmtInt(envelope?.virtualUsers)}</dd>
            <dt>Duration</dt>
            <dd className="mono">{fmtSeconds(envelope?.durationSeconds)}</dd>
            <dt>Rate limit</dt>
            <dd className="mono">{fmtRps(envelope?.maxRequestsPerSecond)}</dd>
            <dt>Timeout</dt>
            <dd className="mono">{fmtMs(envelope?.requestTimeoutMs)}</dd>
          </dl>
          {requests.length > 0 && (
            <ol className="cert__requests">
              {requests.map((request, index) => (
                <li key={`${request.method}-${request.path}-${index}`} className={request.enabled === false ? 'is-disabled' : undefined}>
                  <span className="mono cert__method">{request.method}</span>
                  <span className="mono">{request.path}</span>
                  {request.enabled === false && <span className="tag">Skipped</span>}
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="cert__block">
          <h2>Measured</h2>
          <dl className="figures cert__figures">
            <div className="figure">
              <dt>Requests</dt>
              <dd>{fmtInt(data.metrics.totalRequests)}</dd>
            </div>
            <div className="figure">
              <dt>Failed</dt>
              <dd>{fmtInt(data.metrics.failedRequests)}</dd>
            </div>
            <div className="figure">
              <dt>Error rate</dt>
              <dd>{fmtPct(data.metrics.errorRatePercent)}</dd>
            </div>
            <div className="figure">
              <dt>Throughput</dt>
              <dd>{fmtRps(data.metrics.rps)}</dd>
            </div>
          </dl>
          <h3 className="cert__subhead">Latency</h3>
          <LatencyBars p50={data.metrics.p50} p95={data.metrics.p95} p99={data.metrics.p99} budget={data.p95Budget} />
          {!!data.errorClasses?.length && (
            <>
              <h3 className="cert__subhead">Failed requests by cause</h3>
              <ul className="cert__errors">
                {data.errorClasses.map(([key, count]) => (
                  <li key={key}>
                    <span>{errorClassLabel(key)}</span>
                    <span className="mono">{fmtInt(count)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      <section className="cert__section">
        <h2>How the score is built</h2>
        <p className="cert__lede">Five signals with fixed weights. Each bar fills to the points this run earned.</p>
        <SignalBar categories={data.categories} />
      </section>

      {!!data.thresholds?.length && (
        <section className="cert__section">
          <h2>Limits you set</h2>
          <div className="table-wrap">
            <table className="table table--stack cert__table">
              <thead>
                <tr>
                  <th scope="col">Check</th>
                  <th scope="col" className="num">
                    Measured
                  </th>
                  <th scope="col" className="num">
                    Limit
                  </th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {data.thresholds.map(check => (
                  <tr key={check.label}>
                    <td className="cell-lead">{check.label}</td>
                    <td className="num" data-label="Measured">
                      {check.format(check.actual)}
                    </td>
                    <td className="num" data-label="Limit">
                      {isNum(check.limit) ? check.format(check.limit) : 'None set'}
                    </td>
                    <td data-label="Result">
                      <span className={`stamp ${check.passed ? 'stamp--conditional' : 'stamp--investigate'}`}>
                        <span>{check.passed ? 'Within limit' : 'Over limit'}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!!data.telemetry?.length && (
        <section className="cert__section">
          <h2>Over the run</h2>
          <RunPlate points={data.telemetry} duration={duration} rateLimit={envelope?.maxRequestsPerSecond} p95Limit={data.p95Budget} />
        </section>
      )}

      <section className="cert__section">
        <h2>Findings</h2>
        {data.findings?.length ? (
          <ul className="findings">
            {data.findings.map((finding, index) => (
              <li key={`${finding.title}-${index}`} className={`finding finding--${finding.severity ?? 'info'}`}>
                <span className="tag">{finding.severity ?? 'info'}</span>
                <div>
                  <strong>{finding.title}</strong>
                  {finding.evidence && <p>{finding.evidence}</p>}
                  {finding.recommendation && <p className="finding__next">Next step: {finding.recommendation}</p>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="cert__lede">No findings were recorded for this run.</p>
        )}
      </section>

      {children}

      <footer className="cert__foot">
        <h2>What this report does not say</h2>
        <ul>
          {(data.limitations?.length
            ? data.limitations
            : ['Results hold only for the target, environment, load and requests declared above.']
          ).map(item => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p>A readiness score describes what was measured under these conditions. It is not a guarantee or certification of live capacity.</p>
      </footer>
    </article>
  );
}
