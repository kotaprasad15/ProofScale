import { compareTestRuns } from '@proofscale/shared';
import { ArrowUpRight } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { dash, fmtDate, fmtDateTime, fmtMs, fmtRatioPct, fmtRelative, fmtRps, fmtSigned, hostOf, isNum } from '../../lib/format';
import { HARD_CAP_ERROR_RATE_PERCENT, READINESS_BANDS, verdictFor } from '../../lib/readiness';
import { Link, useRouter } from '../../lib/router';
import { Empty, LoadingBlock, Notice, Verdict } from '../../ui/Feedback';
import { SelectField } from '../../ui/Field';
import { useWorkspace } from '../context';
import { useScoredRuns, type ScoredRun } from '../data';
import { shareStatus, useTrackedShares } from '../shareState';

interface Summary {
  p50Ms?: number;
  p95Ms?: number;
  p99Ms?: number;
  errorRate?: number;
  throughputRps?: number;
  totalRequests?: number;
}

const summaryOf = (run: ScoredRun) => (run.summaryMetrics ?? {}) as Summary;
const reportPath = (runId: string) => `/reports?runId=${encodeURIComponent(runId)}`;

function useCompleted() {
  const { projectId } = useWorkspace();
  const query = useScoredRuns(projectId);
  const completed = useMemo(() => (query.data ?? []).filter(run => run.status === 'completed' && isNum(run.score)), [query.data]);
  return { query, completed };
}

function runLabel(run: ScoredRun) {
  return `${run.planName}, ${fmtDateTime(run.finishedAt ?? run.createdAt)} (${run.score})`;
}

/* ---------------- List ---------------- */
function ReportList() {
  const { query, completed } = useCompleted();
  const shares = useTrackedShares();
  const [search, setSearch] = useState('');
  const [band, setBand] = useState('all');
  const [target, setTarget] = useState('all');
  const now = Date.now();
  const targets = useMemo(() => [...new Map(completed.map(run => [run.targetId, run.targetBaseUrl])).entries()], [completed]);
  const filtered = completed.filter(run => {
    const text = `${run.planName} ${run.targetBaseUrl}`.toLowerCase();
    if (search && !text.includes(search.trim().toLowerCase())) return false;
    if (band !== 'all' && verdictFor(run.score).tone !== band) return false;
    if (target !== 'all' && run.targetId !== target) return false;
    return true;
  });

  if (query.isLoading) return <LoadingBlock label="Loading reports" />;
  if (query.isError) return <Notice tone="bad" title="Reports could not be loaded.">{query.error.message}</Notice>;
  if (!completed.length) {
    return (
      <div className="panel">
        <Empty
          title="No reports yet"
          action={
            <Link to="/runs" className="btn btn--sm">
              Go to runs
            </Link>
          }
        >
          A report appears here when a run completes.
        </Empty>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="toolbar" role="search">
        <label className="toolbar__search">
          <span className="sr-only">Search reports</span>
          <input className="input" type="search" placeholder="Search plan or address" value={search} onChange={event => setSearch(event.target.value)} />
        </label>
        <label>
          <span className="sr-only">Verdict</span>
          <select className="select" value={band} onChange={event => setBand(event.target.value)}>
            <option value="all">Every verdict</option>
            {READINESS_BANDS.map(item => (
              <option key={item.tone} value={item.tone}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        {targets.length > 1 && (
          <label>
            <span className="sr-only">Target</span>
            <select className="select" value={target} onChange={event => setTarget(event.target.value)}>
              <option value="all">Every target</option>
              {targets.map(([id, url]) => (
                <option key={id} value={id}>
                  {hostOf(url)}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="toolbar__count" aria-live="polite">
          {filtered.length} of {completed.length}
        </span>
      </div>
      {!filtered.length ? (
        <Empty title="No reports match">Clear the search or choose another verdict.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table table--stack">
            <thead>
              <tr>
                <th scope="col">Report</th>
                <th scope="col">Finished</th>
                <th scope="col">Score</th>
                <th scope="col" className="num">
                  p95
                </th>
                <th scope="col" className="num">
                  Errors
                </th>
                <th scope="col">Share link</th>
                <th scope="col">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(run => {
                const summary = summaryOf(run);
                const share = shareStatus(shares, run.id, now);
                return (
                  <tr key={run.id}>
                    <td className="cell-lead">
                      <div className="cell-main">
                        <Link to={reportPath(run.id)} className="cell-link">
                          {run.planName}
                        </Link>
                        <span className="mono">{hostOf(run.targetBaseUrl)}</span>
                      </div>
                    </td>
                    <td data-label="Finished">
                      <time dateTime={String(run.finishedAt ?? run.createdAt)} title={fmtDateTime(run.finishedAt ?? run.createdAt)}>
                        {fmtRelative(run.finishedAt ?? run.createdAt)}
                      </time>
                    </td>
                    <td data-label="Score">
                      <span className="score-cell">
                        <span className="score-num">{run.score}</span>
                        <Verdict score={run.score} label={run.readinessLabel} />
                      </span>
                    </td>
                    <td className="num" data-label="p95">
                      {fmtMs(summary.p95Ms)}
                    </td>
                    <td className="num" data-label="Errors">
                      {fmtRatioPct(summary.errorRate)}
                    </td>
                    <td data-label="Share link">
                      {share === 'Not tracked' ? <span className="muted">None from this browser</span> : <span className={`tag${share === 'Active' ? ' tag--accent' : ''}`}>{share}</span>}
                    </td>
                    <td className="actions">
                      <Link to={reportPath(run.id)} className="icon-btn" aria-label={`Open the report for ${run.planName}`}>
                        <ArrowUpRight size={16} />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ---------------- Compare ---------------- */
function Delta({ value, unit, better }: { value: number | null; unit: string; better: 'up' | 'down' }) {
  if (value === null || !Number.isFinite(value)) return <span className="muted">{dash}</span>;
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return <span className="delta">no change</span>;
  const good = better === 'up' ? rounded > 0 : rounded < 0;
  return <span className={`delta ${good ? 'delta--good' : 'delta--bad'}`}>{fmtSigned(rounded, unit)}</span>;
}

function Compare({ params }: { params: Record<string, string> }) {
  const { navigate } = useRouter();
  const { query, completed } = useCompleted();
  const newest = completed[0];
  const defaultBase = newest ? completed.find(run => run.id !== newest.id && run.targetId === newest.targetId) ?? completed[1] : undefined;
  const current = completed.find(run => run.id === params.current) ?? newest;
  const baseline = completed.find(run => run.id === params.baseline) ?? defaultBase;

  const pick = (key: 'baseline' | 'current', id: string) => {
    const next = new URLSearchParams({ view: 'compare', baseline: baseline?.id ?? '', current: current?.id ?? '' });
    next.set(key, id);
    navigate(`/reports?${next.toString()}`, { replace: true, keepScroll: true });
  };

  if (query.isLoading) return <LoadingBlock label="Loading reports" />;
  if (completed.length < 2 || !baseline || !current) {
    return (
      <div className="panel">
        <Empty title="Two completed runs needed">Comparison lines up two reports side by side. Run a plan twice to compare the results.</Empty>
      </div>
    );
  }

  const a = summaryOf(baseline);
  const b = summaryOf(current);
  const result = compareTestRuns(
    { id: baseline.id, score: baseline.score, summaryMetrics: a as never },
    { id: current.id, score: current.score, summaryMetrics: b as never },
  );
  const diff = (x?: number, y?: number) => (isNum(x) && isNum(y) ? y - x : null);
  const rows = [
    { label: 'Score', a: String(baseline.score), b: String(current.score), delta: <Delta value={diff(baseline.score ?? undefined, current.score ?? undefined)} unit=" pts" better="up" /> },
    { label: 'p50 latency', a: fmtMs(a.p50Ms), b: fmtMs(b.p50Ms), delta: <Delta value={diff(a.p50Ms, b.p50Ms)} unit=" ms" better="down" /> },
    { label: 'p95 latency', a: fmtMs(a.p95Ms), b: fmtMs(b.p95Ms), delta: <Delta value={diff(a.p95Ms, b.p95Ms)} unit=" ms" better="down" /> },
    { label: 'p99 latency', a: fmtMs(a.p99Ms), b: fmtMs(b.p99Ms), delta: <Delta value={diff(a.p99Ms, b.p99Ms)} unit=" ms" better="down" /> },
    {
      label: 'Error rate',
      a: fmtRatioPct(a.errorRate),
      b: fmtRatioPct(b.errorRate),
      delta: <Delta value={isNum(a.errorRate) && isNum(b.errorRate) ? (b.errorRate - a.errorRate) * 100 : null} unit=" pp" better="down" />,
    },
    { label: 'Throughput', a: fmtRps(a.throughputRps), b: fmtRps(b.throughputRps), delta: <Delta value={diff(a.throughputRps, b.throughputRps)} unit=" req/s" better="up" /> },
  ];
  const statusText = result.regressionStatus === 'improved' ? 'Improved' : result.regressionStatus === 'regressed' ? 'Regressed' : 'Stable';

  return (
    <div className="compare">
      <div className="panel compare__pickers">
        <SelectField label="Baseline" value={baseline.id} onChange={event => pick('baseline', event.target.value)}>
          {completed.map(run => (
            <option key={run.id} value={run.id}>
              {runLabel(run)}
            </option>
          ))}
        </SelectField>
        <SelectField label="Compared with" value={current.id} onChange={event => pick('current', event.target.value)}>
          {completed.map(run => (
            <option key={run.id} value={run.id}>
              {runLabel(run)}
            </option>
          ))}
        </SelectField>
      </div>

      {baseline.targetId !== current.targetId && (
        <Notice>These runs tested different addresses, so differences may come from the targets rather than a change.</Notice>
      )}

      <section className="panel compare__result" aria-labelledby="compare-title">
        <div className="compare__verdict">
          <span className={`stamp stamp--lg ${result.regressionStatus === 'regressed' ? 'stamp--investigate' : result.regressionStatus === 'improved' ? 'stamp--conditional' : 'stamp--none'}`}>
            <span>{statusText}</span>
          </span>
          <h2 id="compare-title">
            {fmtSigned(result.scoreDiff)} points, p95 {fmtSigned(result.p95DiffMs, ' ms')}
          </h2>
          <p className="muted">Improved or regressed means the score moved 5 points or more, p95 moved 50 ms or more, or errors rose by more than 1 point.</p>
        </div>
        <div className="table-wrap">
          <table className="table compare__table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col" className="num">
                  <Link to={reportPath(baseline.id)} className="cell-link">
                    Baseline
                  </Link>
                  <span className="compare__date">{fmtDate(baseline.finishedAt ?? baseline.createdAt)}</span>
                </th>
                <th scope="col" className="num">
                  <Link to={reportPath(current.id)} className="cell-link">
                    Compared
                  </Link>
                  <span className="compare__date">{fmtDate(current.finishedAt ?? current.createdAt)}</span>
                </th>
                <th scope="col" className="num">
                  Change
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td className="num">{row.a}</td>
                  <td className="num">{row.b}</td>
                  <td className="num">{row.delta}</td>
                </tr>
              ))}
              <tr>
                <th scope="row">Verdict</th>
                <td className="num">
                  <Verdict score={baseline.score} label={baseline.readinessLabel} />
                </td>
                <td className="num">
                  <Verdict score={current.score} label={current.readinessLabel} />
                </td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* ---------------- Trends ---------------- */
interface TrendPoint {
  runId: string;
  at: string;
  value: number | null;
}

function SmallMultiple({
  title,
  points,
  format,
  lines = [],
  floor = 0,
  ceiling,
}: {
  title: string;
  points: TrendPoint[];
  format: (value: number) => string;
  lines?: Array<{ value: number; label: string; tone?: 'bad' | 'muted' }>;
  floor?: number;
  ceiling?: number;
}) {
  const id = useId();
  const valid = points.filter((point): point is TrendPoint & { value: number } => isNum(point.value));
  const width = 320;
  const height = 120;
  const top = ceiling ?? Math.max(...valid.map(point => point.value), ...lines.map(line => line.value), 1) * 1.15;
  const x = (index: number) => (valid.length < 2 ? width / 2 : 8 + (index / (valid.length - 1)) * (width - 16));
  const y = (value: number) => height - 6 - ((value - floor) / Math.max(1e-9, top - floor)) * (height - 12);
  const path = valid.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ');
  const last = valid[valid.length - 1];
  return (
    <figure className="trend" aria-labelledby={`${id}-title`}>
      <figcaption className="trend__head">
        <span id={`${id}-title`}>{title}</span>
        <span className="mono">{last ? format(last.value) : dash}</span>
      </figcaption>
      <div className="trend__plot">
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {lines.map(line => (
            <line
              key={line.label}
              x1="0"
              x2={width}
              y1={y(line.value)}
              y2={y(line.value)}
              className={`trend__rule${line.tone === 'bad' ? ' trend__rule--bad' : ''}`}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {path && <path d={path} className="trend__line" vectorEffect="non-scaling-stroke" />}
        </svg>
        {valid.map((point, index) => (
          <span key={point.runId} className="trend__dot" style={{ left: `${(x(index) / width) * 100}%`, top: `${(y(point.value) / height) * 100}%` }} />
        ))}
        {lines.map(line => (
          <span key={line.label} className={`trend__rule-label mono${line.tone === 'bad' ? ' is-bad' : ''}`} style={{ top: `${(y(line.value) / height) * 100}%` }}>
            {line.label}
          </span>
        ))}
      </div>
      {valid.length > 0 && (
        <div className="trend__axis mono" aria-hidden="true">
          <span>{fmtDate(valid[0].at)}</span>
          {valid.length > 1 && <span>{fmtDate(last!.at)}</span>}
        </div>
      )}
      <p className="sr-only">
        {valid.length ? `${title}: ${valid.length} runs. Latest ${format(last!.value)}.` : `${title}: no data.`}
      </p>
    </figure>
  );
}

function Trends({ params }: { params: Record<string, string> }) {
  const { navigate } = useRouter();
  const { query, completed } = useCompleted();
  const targets = useMemo(() => [...new Map(completed.map(run => [run.targetId, run.targetBaseUrl])).entries()], [completed]);
  const targetId = params.target && targets.some(([id]) => id === params.target) ? params.target : targets[0]?.[0];
  const runs = useMemo(() => completed.filter(run => run.targetId === targetId).slice(0, 30).reverse(), [completed, targetId]);

  if (query.isLoading) return <LoadingBlock label="Loading history" />;
  if (!completed.length) {
    return (
      <div className="panel">
        <Empty title="No history yet">Trends appear once a target has completed runs.</Empty>
      </div>
    );
  }

  const series = (pick: (run: ScoredRun) => number | null | undefined): TrendPoint[] =>
    runs.map(run => ({ runId: run.id, at: String(run.finishedAt ?? run.createdAt), value: pick(run) ?? null }));

  return (
    <div className="trends">
      <div className="trends__bar">
        {targets.length > 1 ? (
          <SelectField
            label="Target"
            value={targetId}
            onChange={event => navigate(`/reports?view=trends&target=${encodeURIComponent(event.target.value)}`, { replace: true, keepScroll: true })}
          >
            {targets.map(([id, url]) => (
              <option key={id} value={id}>
                {hostOf(url)}
              </option>
            ))}
          </SelectField>
        ) : (
          <p className="url">{targets[0] ? hostOf(targets[0][1]) : ''}</p>
        )}
        <p className="muted">
          {runs.length} completed {runs.length === 1 ? 'run' : 'runs'}, oldest on the left.
        </p>
      </div>
      <div className="trends__grid">
        <SmallMultiple
          title="Score"
          points={series(run => run.score)}
          format={value => String(Math.round(value))}
          ceiling={100}
          lines={[
            { value: 90, label: 'Ready 90', tone: 'muted' },
            { value: 50, label: 'Not ready below 50', tone: 'bad' },
          ]}
        />
        <SmallMultiple title="p95 latency" points={series(run => summaryOf(run).p95Ms)} format={fmtMs} />
        <SmallMultiple
          title="Error rate"
          points={series(run => (isNum(summaryOf(run).errorRate) ? summaryOf(run).errorRate! * 100 : null))}
          format={value => fmtRatioPct(value / 100)}
          lines={[{ value: HARD_CAP_ERROR_RATE_PERCENT, label: `Cap ${HARD_CAP_ERROR_RATE_PERCENT}%`, tone: 'bad' }]}
        />
        <SmallMultiple title="Throughput" points={series(run => summaryOf(run).throughputRps)} format={fmtRps} />
      </div>
      <details className="panel trends__data">
        <summary>Show the numbers as a table</summary>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Finished</th>
                <th scope="col" className="num">
                  Score
                </th>
                <th scope="col" className="num">
                  p95
                </th>
                <th scope="col" className="num">
                  Errors
                </th>
                <th scope="col" className="num">
                  Throughput
                </th>
              </tr>
            </thead>
            <tbody>
              {[...runs].reverse().map(run => (
                <tr key={run.id}>
                  <td>
                    <Link to={reportPath(run.id)} className="cell-link">
                      {fmtDateTime(run.finishedAt ?? run.createdAt)}
                    </Link>
                  </td>
                  <td className="num">{run.score}</td>
                  <td className="num">{fmtMs(summaryOf(run).p95Ms)}</td>
                  <td className="num">{fmtRatioPct(summaryOf(run).errorRate)}</td>
                  <td className="num">{fmtRps(summaryOf(run).throughputRps)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

export function Reports({ params }: { params: Record<string, string> }) {
  const { projectName } = useWorkspace();
  const view = params.view === 'compare' ? 'compare' : params.view === 'trends' ? 'trends' : 'list';
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Reports</h1>
          <p>Every completed run in {projectName} has a report. Compare two, or follow a target over time.</p>
        </div>
      </header>
      <nav className="subnav" aria-label="Reports sections">
        <Link to="/reports" replace keepScroll aria-current={view === 'list' ? 'page' : undefined}>
          All reports
        </Link>
        <Link to="/reports?view=compare" replace keepScroll aria-current={view === 'compare' ? 'page' : undefined}>
          Compare
        </Link>
        <Link to="/reports?view=trends" replace keepScroll aria-current={view === 'trends' ? 'page' : undefined}>
          Trends
        </Link>
      </nav>
      {view === 'list' && <ReportList />}
      {view === 'compare' && <Compare params={params} />}
      {view === 'trends' && <Trends params={params} />}
    </div>
  );
}
