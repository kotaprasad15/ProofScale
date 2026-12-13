import { ArrowUpRight, Check } from 'lucide-react';
import { useMemo } from 'react';
import { fmtMs, fmtRatioPct, fmtRelative, fmtRps, fmtSigned, hostOf, isNum } from '../../lib/format';
import { Link } from '../../lib/router';
import { Empty, isActiveStatus, LoadingBlock, Notice, RunStatus, Verdict } from '../../ui/Feedback';
import { trpc } from '../../utils/trpc';
import { SignalBar, Sparkline } from '../components/Charts';
import { useCan, useWorkspace } from '../context';
import { usePlans, useProjectRuns, useTargets, type ScoredRun } from '../data';

interface Summary {
  p95Ms?: number;
  errorRate?: number;
  throughputRps?: number;
}

function reportPath(runId: string) {
  return `/reports?runId=${encodeURIComponent(runId)}`;
}

function LatestVerdict({ latest, previous }: { latest: ScoredRun; previous?: ScoredRun }) {
  const summary = (latest.summaryMetrics ?? {}) as Summary;
  const delta = previous && isNum(previous.score) && isNum(latest.score) ? latest.score - previous.score : null;
  return (
    <section className="panel latest" aria-labelledby="latest-title">
      <div className="latest__score">
        <span className="latest__num mono">{latest.score}</span>
        <span className="latest__of">out of 100</span>
      </div>
      <div className="latest__main">
        <p className="latest__eyebrow">Latest verdict</p>
        <h2 id="latest-title">{latest.planName}</h2>
        <p className="url">{latest.targetBaseUrl}</p>
        <div className="latest__stamp">
          <Verdict score={latest.score} label={latest.readinessLabel} size="lg" />
          <span className="muted">
            Finished {fmtRelative(latest.finishedAt ?? latest.createdAt)}
            {delta !== null && delta !== 0 && <>, {fmtSigned(delta)} points on the run before</>}
            {delta === 0 && <>, the same score as the run before</>}
          </span>
        </div>
      </div>
      <div className="latest__side">
        <SignalBar categories={latest.scoreBreakdown?.categories} compact />
        <dl className="figures latest__figures">
          <div className="figure">
            <dt>p95</dt>
            <dd>{fmtMs(summary.p95Ms)}</dd>
          </div>
          <div className="figure">
            <dt>Errors</dt>
            <dd>{fmtRatioPct(summary.errorRate)}</dd>
          </div>
          <div className="figure">
            <dt>Throughput</dt>
            <dd>{fmtRps(summary.throughputRps)}</dd>
          </div>
        </dl>
        <Link to={reportPath(latest.id)} className="btn btn--primary">
          Open report
          <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

function FirstRun({ hasPlan, hasRun }: { hasPlan: boolean; hasRun: boolean }) {
  const can = useCan();
  const steps = [
    {
      done: hasPlan,
      title: 'Describe the test',
      body: 'The address to test, the requests to send, and the load and limits. A preset fills in sensible numbers.',
      action: can('editTestPlans') ? { to: '/plans/new', label: 'Create a test' } : null,
    },
    {
      done: hasRun,
      title: 'Approve it and run it',
      body: 'The worker sends the requests from our servers, inside the limits you set. A smoke test takes about a minute.',
      action: { to: hasPlan ? '/runs' : '/plans', label: 'Go to runs' },
    },
    {
      done: false,
      title: 'Read the report',
      body: 'A score out of 100, how it was built, and every limit you set, measured. Share it with a link that expires.',
      action: null,
    },
  ];
  const current = steps.findIndex(step => !step.done);
  return (
    <section className="panel checklist" aria-labelledby="checklist-title">
      <div className="panel__head">
        <h2 id="checklist-title">Get your first readiness report</h2>
        <p>Three steps. Nothing is sent until you start a run.</p>
      </div>
      <ol className="checklist__steps">
        {steps.map((step, index) => (
          <li key={step.title} className={step.done ? 'is-done' : index === current ? 'is-current' : undefined}>
            <span className="checklist__mark mono" aria-hidden="true">
              {step.done ? <Check size={16} /> : index + 1}
            </span>
            <div className="checklist__text">
              <strong>
                {step.title}
                {step.done && <span className="sr-only"> (done)</span>}
              </strong>
              <p>{step.body}</p>
            </div>
            {!step.done && index === current && step.action && (
              <Link to={step.action.to} className="btn btn--primary btn--sm">
                {step.action.label}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

interface Attention {
  key: string;
  tone: 'bad' | 'info' | 'neutral';
  title: string;
  body?: string;
  to: string;
  action: string;
}

export function Overview() {
  const { projectId, projectName } = useWorkspace();
  const can = useCan();
  const project = useProjectRuns(projectId);
  const targets = useTargets(projectId);
  const plans = usePlans(projectId);
  const killSwitch = trpc.system.killSwitchStatus.useQuery(undefined, { refetchInterval: 30_000 });

  const runs = project.runs;
  // Live status (from the execution record) and score must agree before a run counts as a verdict.
  const completed = useMemo(
    () => runs.flatMap(run => (run.scored && run.status === 'completed' && isNum(run.score) ? [run.scored] : [])),
    [runs],
  );
  const execRuns = useMemo(() => project.execRuns.map(run => run.exec), [project.execRuns]);
  const latest = completed[0];
  const previous = latest ? completed.find(run => run.id !== latest.id && run.targetId === latest.targetId) : undefined;

  const board = useMemo(
    () =>
      (targets.data ?? []).map(target => {
        const history = completed.filter(run => run.targetId === target.id);
        return { target, last: history[0], scores: history.slice(0, 12).reverse().map(run => run.score as number) };
      }),
    [targets.data, completed],
  );

  const attention = useMemo(() => {
    const items: Attention[] = [];
    if (killSwitch.data?.enabled) {
      items.push({ key: 'halt', tone: 'bad', title: 'Testing is halted', body: 'The kill switch is on, so no run can start.', to: '/settings?section=safety', action: 'Review' });
    }
    for (const run of execRuns) {
      if (isActiveStatus(run.status)) {
        const progress = run.progress;
        items.push({
          key: `live-${run.id}`,
          tone: 'info',
          title: `${run.envelope?.name ?? 'A test'} is running`,
          body: progress ? `${Math.round(progress.elapsedSeconds)} s of ${progress.durationSeconds} s, ${progress.totalRequests} requests so far.` : 'Waiting for the worker.',
          to: `/runs?runId=${encodeURIComponent(run.id)}`,
          action: 'Watch',
        });
      }
    }
    const weekAgo = Date.now() - 7 * 86_400_000;
    for (const run of execRuns.filter(item => item.status === 'failed' && Date.parse(item.finishedAt ?? item.requestedAt) > weekAgo).slice(0, 3)) {
      items.push({
        key: `failed-${run.id}`,
        tone: 'bad',
        title: `${run.envelope?.name ?? 'A run'} failed`,
        body: run.failureReason ?? undefined,
        to: `/runs?runId=${encodeURIComponent(run.id)}`,
        action: 'Details',
      });
    }
    for (const { target, last } of board) {
      if (last && isNum(last.score) && last.score < 75) {
        items.push({
          key: `low-${target.id}`,
          tone: 'bad',
          title: `${hostOf(target.baseUrl)} scored ${last.score}`,
          body: last.score < 50 ? 'Not ready. Read the findings before releasing.' : 'Needs investigation before release.',
          to: reportPath(last.id),
          action: 'Report',
        });
      }
    }
    const drafts = (plans.data ?? []).filter(plan => plan.status === 'draft');
    if (drafts.length && can('editTestPlans')) {
      items.push({
        key: 'drafts',
        tone: 'neutral',
        title: `${drafts.length} draft ${drafts.length === 1 ? 'plan is' : 'plans are'} waiting for approval`,
        body: drafts
          .slice(0, 3)
          .map(plan => plan.name)
          .join(', '),
        to: '/plans',
        action: 'Review',
      });
    }
    return items;
  }, [killSwitch.data, execRuns, board, plans.data, can]);

  const loading = project.scoresLoading || targets.isLoading;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Overview</h1>
          <p>Readiness for {projectName}: the latest verdict, each target's score history, and anything that needs you.</p>
        </div>
        {can('editTestPlans') && (
          <div className="page-head__actions">
            <Link to="/plans/new" className="btn btn--primary">
              New test
            </Link>
          </div>
        )}
      </header>

      {project.scoresError && <Notice tone="bad" title="Scores could not be loaded.">{project.scoresError.message}</Notice>}

      {loading ? (
        <LoadingBlock label="Loading the overview" />
      ) : latest ? (
        <LatestVerdict latest={latest} previous={previous} />
      ) : (
        <FirstRun hasPlan={!!plans.data?.length} hasRun={runs.length > 0} />
      )}

      <div className="split overview-split">
        <section className="panel" aria-labelledby="board-title">
          <div className="panel__head">
            <h2 id="board-title">Targets</h2>
            {can('manageTargets') && (
              <Link to="/targets" className="text-link">
                Manage targets
              </Link>
            )}
          </div>
          {board.length === 0 ? (
            <Empty
              title="No targets yet"
              action={
                can('manageTargets') ? (
                  <Link to="/targets?add=1" className="btn btn--sm">
                    Add a target
                  </Link>
                ) : undefined
              }
            >
              Every address you test appears here with its score history.
            </Empty>
          ) : (
            <ul className="board">
              {board.map(({ target, last, scores }) => (
                <li key={target.id} className="board__row">
                  <div className="cell-main board__name">
                    <strong className="mono">{hostOf(target.baseUrl)}</strong>
                    <span>
                      {target.environment}
                      {last ? `, last run ${fmtRelative(last.finishedAt ?? last.createdAt)}` : ', not run yet'}
                    </span>
                  </div>
                  <Sparkline values={scores} label={`Score history for ${hostOf(target.baseUrl)}: ${scores.join(', ')}`} />
                  <span className="board__score">
                    <span className="score-num">{last ? last.score : '—'}</span>
                    <Verdict score={last?.score} label={last?.readinessLabel} />
                  </span>
                  {last ? (
                    <Link to={reportPath(last.id)} className="icon-btn" aria-label={`Latest report for ${hostOf(target.baseUrl)}`}>
                      <ArrowUpRight size={16} />
                    </Link>
                  ) : (
                    <span className="board__spacer" aria-hidden="true" />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel" aria-labelledby="attention-title">
          <div className="panel__head">
            <h2 id="attention-title">Needs attention</h2>
          </div>
          {attention.length === 0 ? (
            <p className="panel__body muted">Nothing needs you right now.</p>
          ) : (
            <ul className="attention">
              {attention.map(item => (
                <li key={item.key} className={`attention__item attention__item--${item.tone}`}>
                  <div>
                    <strong>{item.title}</strong>
                    {item.body && <p>{item.body}</p>}
                  </div>
                  <Link to={item.to} className="btn btn--sm">
                    {item.action}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {runs.length > 0 && (
        <section aria-labelledby="recent-title">
          <div className="section-title">
            <h2 id="recent-title">Recent runs</h2>
            <Link to="/reports" className="text-link">
              All reports
            </Link>
          </div>
          <div className="panel table-wrap">
            <table className="table table--stack">
              <thead>
                <tr>
                  <th scope="col">Plan</th>
                  <th scope="col">Status</th>
                  <th scope="col">Finished</th>
                  <th scope="col" className="num">
                    p95
                  </th>
                  <th scope="col">Score</th>
                </tr>
              </thead>
              <tbody>
                {runs.slice(0, 5).map(run => {
                  const summary = (run.scored?.summaryMetrics ?? {}) as Summary;
                  const p95 = summary.p95Ms ?? run.exec?.result?.p95LatencyMs;
                  return (
                    <tr key={run.id}>
                      <td className="cell-lead">
                        <div className="cell-main">
                          {run.status === 'completed' ? (
                            <Link to={reportPath(run.id)} className="cell-link">
                              {run.name}
                            </Link>
                          ) : (
                            <strong>{run.name}</strong>
                          )}
                          <span className="mono">{hostOf(run.targetBaseUrl)}</span>
                        </div>
                      </td>
                      <td data-label="Status">
                        <RunStatus status={run.status} />
                      </td>
                      <td data-label="Finished">{run.finishedAt ? fmtRelative(run.finishedAt) : '—'}</td>
                      <td className="num" data-label="p95">
                        {fmtMs(p95)}
                      </td>
                      <td data-label="Score">
                        {isNum(run.score) ? (
                          <span className="score-cell">
                            <span className="score-num">{run.score}</span>
                            <Verdict score={run.score} label={run.readinessLabel} />
                          </span>
                        ) : (
                          <span className="muted">Not scored</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
