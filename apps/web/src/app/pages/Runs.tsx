import type { RunProgress, TestPlan, TestRun } from '@proofscale/shared';
import { ArrowUpRight, Play, Square } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { errorMessage, fmtInt, fmtMs, fmtPct, fmtRelative, fmtRps, fmtSeconds, hostOf, isNum } from '../../lib/format';
import { Link, useRouter } from '../../lib/router';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Empty, isActiveStatus, LoadingBlock, Notice, RunStatus, Verdict } from '../../ui/Feedback';
import { testExecApi } from '../../utils/api';
import { trpc } from '../../utils/trpc';
import { ProductionDialog } from '../components/ProductionDialog';
import { RunPlate } from '../components/RunPlate';
import { useCan, useWorkspace } from '../context';
import { telemetryFromResult, usePlans, useProjectRuns, useRefreshExec, useRunStreamConnected, type TelemetryPoint } from '../data';

type Series = Record<string, { points: TelemetryPoint[]; last: RunProgress }>;

/**
 * The worker reports cumulative counters while a run is live. Each new snapshot
 * becomes one point: the current request rate, and the error share of the
 * requests sent since the previous snapshot, and p95 latency over the most
 * recent responses. The finished run redraws from every recorded request.
 */
function useLiveSeries(runs: TestRun[]) {
  const [series, setSeries] = useState<Series>({});
  useEffect(() => {
    setSeries(current => {
      let next = current;
      for (const run of runs) {
        const progress = run.progress;
        if (!progress || !isActiveStatus(run.status)) continue;
        const previous = current[run.id];
        if (previous && progress.elapsedSeconds <= previous.last.elapsedSeconds) continue;
        const sent = progress.totalRequests - (previous?.last.totalRequests ?? 0);
        const failed = progress.failedRequests - (previous?.last.failedRequests ?? 0);
        const point: TelemetryPoint = {
          t: progress.elapsedSeconds,
          rps: progress.currentRps,
          p95: progress.p95LatencyMs ?? null,
          errorPct: sent > 0 ? (failed / sent) * 100 : 0,
        };
        if (next === current) next = { ...current };
        next[run.id] = { points: [...(previous?.points ?? []), point], last: progress };
      }
      return next;
    });
  }, [runs]);
  return series;
}

function errorRateOf(run: TestRun) {
  if (run.result) return run.result.errorRatePercent;
  const progress = run.progress;
  if (progress && progress.totalRequests > 0) return (progress.failedRequests / progress.totalRequests) * 100;
  return null;
}

function Launcher({ plans, onStarted }: { plans: TestPlan[]; onStarted: (runId: string) => void }) {
  const can = useCan();
  const { isDemo } = useWorkspace();
  const killSwitch = trpc.system.killSwitchStatus.useQuery(undefined, { refetchInterval: 30_000 });
  const [startingId, setStartingId] = useState<string | null>(null);
  const [production, setProduction] = useState<TestPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const halted = !!killSwitch.data?.enabled;
  const approved = plans.filter(plan => plan.status === 'approved');
  const drafts = plans.filter(plan => plan.status === 'draft');

  const start = async (plan: TestPlan, confirmProduction = false) => {
    setError(null);
    if (plan.environment === 'production' && !confirmProduction) {
      setProduction(plan);
      return;
    }
    setStartingId(plan.id);
    try {
      const { runId } = await testExecApi.startRun(plan.id, confirmProduction);
      setProduction(null);
      onStarted(runId);
    } catch (err) {
      setError(errorMessage(err, 'The run could not be started.'));
      setProduction(null);
    } finally {
      setStartingId(null);
    }
  };

  return (
    <section className="panel" aria-labelledby="launch-title">
      <div className="panel__head">
        <h2 id="launch-title">Start a run</h2>
        <p>Approved plans run on the server-side worker.</p>
      </div>
      <div className="panel__body launch">
        {halted && <Notice tone="bad" title="Testing is halted.">No new runs can start while the kill switch is on.</Notice>}
        {error && (
          <Notice tone="bad" onDismiss={() => setError(null)}>
            {error}
          </Notice>
        )}
        {!can('createRuns') && <Notice>Your role can view runs but not start them.</Notice>}
        {approved.length === 0 ? (
          <Empty
            title="No approved plans"
            action={
              can('editTestPlans') ? (
                <Link to="/plans/new" className="btn btn--primary btn--sm">
                  Create a test
                </Link>
              ) : undefined
            }
          >
            A plan must be approved before it can run.{drafts.length ? ` ${drafts.length} draft${drafts.length === 1 ? ' is' : 's are'} waiting in Plans.` : ''}
          </Empty>
        ) : (
          <ul className="launch__list">
            {approved.map(plan => (
              <li key={plan.id} className="launch__item">
                <div className="cell-main">
                  <strong>{plan.name}</strong>
                  <span className="mono">{hostOf(plan.targetBaseUrl)}</span>
                  <span className="launch__meta">
                    <span className="mono">
                      {plan.virtualUsers} users · {fmtSeconds(plan.durationSeconds)} · {plan.maxRequestsPerSecond} req/s
                    </span>
                    {plan.environment === 'production' && <span className="tag tag--prod">production</span>}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant={plan.environment === 'production' ? 'secondary' : 'primary'}
                  disabled={!can('createRuns') || halted || startingId !== null || isDemo}
                  title={isDemo ? 'Runs cannot start in the read-only demo' : undefined}
                  onClick={() => void start(plan)}
                >
                  <Play size={14} aria-hidden="true" />
                  {startingId === plan.id ? 'Starting…' : 'Run'}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {isDemo && <p className="launch__note">The demo is read-only, so runs cannot start here.</p>}
      </div>
      <ProductionDialog plan={production} starting={!!startingId} onClose={() => setProduction(null)} onConfirm={() => production && void start(production, true)} />
    </section>
  );
}

function RunFocus({ run, series, score }: { run: TestRun; series?: TelemetryPoint[]; score?: { score: number | null; label: string | null } }) {
  const can = useCan();
  const refresh = useRefreshExec(run.projectId);
  const [confirmStop, setConfirmStop] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = isActiveStatus(run.status);
  const envelope = run.envelope;
  const progress = run.progress;
  const duration = progress?.durationSeconds || envelope?.durationSeconds || run.result?.durationSeconds || 60;
  const elapsed = run.result ? run.result.durationSeconds : progress?.elapsedSeconds ?? 0;
  const points = run.result ? telemetryFromResult(run.result) : series ?? [];
  const total = run.result?.totalRequests ?? progress?.totalRequests;
  const failed = run.result?.failedRequests ?? progress?.failedRequests;
  const rate = run.result?.requestsPerSecond ?? progress?.currentRps;
  const p95 = run.result?.p95LatencyMs ?? progress?.p95LatencyMs;
  const streaming = useRunStreamConnected(run.projectId);

  const stop = async () => {
    setStopping(true);
    setError(null);
    try {
      await testExecApi.cancelRun(run.id, 'Stopped from the Runs page');
      setConfirmStop(false);
      refresh();
    } catch (err) {
      setError(errorMessage(err, 'The run could not be stopped.'));
    } finally {
      setStopping(false);
    }
  };

  return (
    <section className="panel run-focus" aria-labelledby="focus-title">
      <div className="run-focus__head">
        <div className="cell-main">
          <span className="run-focus__status">
            <RunStatus status={run.status} />
            {run.environment === 'production' && <span className="tag tag--prod">production</span>}
          </span>
          <h2 id="focus-title">{envelope?.name ?? 'Test run'}</h2>
          <span className="url">{run.targetBaseUrl}</span>
        </div>
        <div className="run-focus__actions">
          {active && (can('cancelAnyRun') || can('cancelOwnRuns')) && run.status !== 'cancelling' && (
            <Button variant="quiet-danger" onClick={() => setConfirmStop(true)}>
              <Square size={14} aria-hidden="true" />
              Stop run
            </Button>
          )}
          {run.status === 'completed' && (
            <Link to={`/reports?runId=${encodeURIComponent(run.id)}`} className="btn btn--primary">
              Open report
              <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>

      {error && (
        <Notice tone="bad" onDismiss={() => setError(null)}>
          {error}
        </Notice>
      )}
      {run.status === 'failed' && <Notice tone="bad" title="The run failed.">{run.failureReason || 'The worker did not record a reason.'}</Notice>}
      {run.status === 'cancelled' && <Notice title="The run was stopped.">{run.cancelReason || 'Stopped before the planned duration.'}</Notice>}
      {run.status === 'queued' && <Notice live>Waiting for the worker to pick this run up.</Notice>}

      <div className="run-focus__progress">
        <div className="progress" role="progressbar" aria-label="Run progress" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={Math.min(elapsed, duration)}>
          <span className="progress__bar" style={{ transform: `scaleX(${Math.min(1, elapsed / Math.max(1, duration))})` }} />
        </div>
        <span className="mono">
          {fmtInt(Math.min(elapsed, duration))} s of {fmtInt(duration)} s
        </span>
      </div>

      <dl className="figures run-focus__figures">
        <div className="figure">
          <dt>Requests sent</dt>
          <dd>{fmtInt(total)}</dd>
        </div>
        <div className="figure">
          <dt>Failed</dt>
          <dd>{fmtInt(failed)}</dd>
        </div>
        <div className="figure">
          <dt>{active ? 'Current rate' : 'Average rate'}</dt>
          <dd>{fmtRps(rate)}</dd>
        </div>
        <div className="figure">
          <dt>Error rate</dt>
          <dd>{fmtPct(errorRateOf(run))}</dd>
        </div>
        {isNum(p95) && (
          <div className="figure">
            <dt>{active ? 'Recent p95 latency' : 'p95 latency'}</dt>
            <dd>{fmtMs(p95)}</dd>
          </div>
        )}
        {score && isNum(score.score) && (
          <div className="figure">
            <dt>Score</dt>
            <dd className="run-focus__score">
              {score.score} <Verdict score={score.score} label={score.label} />
            </dd>
          </div>
        )}
      </dl>

      <RunPlate
        points={points}
        duration={duration}
        rateLimit={envelope?.maxRequestsPerSecond}
        p95Limit={envelope?.thresholds?.p95LatencyMs}
        live={active}
        caption={
          active
            ? streaming
              ? 'Live: the worker reports twice a second and each update appears as it lands.'
              : 'Reconnecting to the live feed; checking every 1.5 seconds meanwhile.'
            : run.result
              ? `Bucketed from ${fmtInt(run.result.samples?.length ?? run.result.totalRequests)} recorded requests.`
              : undefined
        }
      />

      <Dialog
        open={confirmStop}
        onClose={() => setConfirmStop(false)}
        role="alertdialog"
        title="Stop this run?"
        description="Requests stop within a few seconds. Anything already measured is kept and marked as stopped."
        actions={
          <>
            <Button variant="ghost" onClick={() => setConfirmStop(false)}>
              Keep running
            </Button>
            <Button variant="danger" disabled={stopping} onClick={() => void stop()}>
              {stopping ? 'Stopping…' : 'Stop run'}
            </Button>
          </>
        }
      />
    </section>
  );
}

export function Runs({ params }: { params: Record<string, string> }) {
  const { projectId, projectName } = useWorkspace();
  const can = useCan();
  const { navigate } = useRouter();
  const project = useProjectRuns(projectId);
  const plansQuery = usePlans(projectId);
  const refresh = useRefreshExec(projectId);

  // Status and score come from one joined record, so they change together.
  const runs = useMemo(() => project.execRuns.map(run => run.exec), [project.execRuns]);
  const series = useLiveSeries(runs);
  const requested = params.runId ? runs.find(run => run.id === params.runId) : undefined;
  const focus = requested ?? runs.find(run => isActiveStatus(run.status)) ?? runs[0];
  const joined = focus ? project.byId.get(focus.id) : undefined;

  const select = (runId: string) => navigate(`/runs?runId=${encodeURIComponent(runId)}`, { replace: true, keepScroll: true });

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Runs</h1>
          <p>Every test the worker has run for {projectName}. A live run updates as it happens.</p>
        </div>
        {can('editTestPlans') && (
          <div className="page-head__actions">
            <Link to="/plans/new" className="btn btn--primary">
              New test
            </Link>
          </div>
        )}
      </header>

      {project.execError && (
        <Notice tone="bad" title="Runs could not be loaded." actions={<Button size="sm" onClick={() => void project.refetch()}>Try again</Button>}>
          {errorMessage(project.execError, 'The API did not respond.')}
        </Notice>
      )}
      {params.runId && !requested && project.isSuccess && (
        <Notice
          title="That run is not in the latest 50."
          actions={
            <Link to={`/reports?runId=${encodeURIComponent(params.runId)}`} className="btn btn--sm">
              Open its report
            </Link>
          }
        >
          Showing the most recent run instead.
        </Notice>
      )}

      <div className="split runs-split">
        <div className="runs-main">
          {project.isLoading ? (
            <LoadingBlock label="Loading runs" />
          ) : focus ? (
            <RunFocus run={focus} series={series[focus.id]?.points} score={joined ? { score: joined.score, label: joined.readinessLabel } : undefined} />
          ) : (
            <div className="panel">
              <Empty title="No runs yet">Start an approved plan and its live measurements appear here.</Empty>
            </div>
          )}
        </div>
        <Launcher
          plans={plansQuery.data ?? []}
          onStarted={runId => {
            refresh();
            select(runId);
          }}
        />
      </div>

      {runs.length > 0 && (
        <section aria-labelledby="all-runs">
          <div className="section-title">
            <h2 id="all-runs">All runs</h2>
            <p>
              {runs.length} {runs.length === 1 ? 'run' : 'runs'}
            </p>
          </div>
          <div className="panel table-wrap">
            <table className="table table--stack">
              <thead>
                <tr>
                  <th scope="col">Run</th>
                  <th scope="col">Status</th>
                  <th scope="col">Started</th>
                  <th scope="col" className="num">
                    Requests
                  </th>
                  <th scope="col" className="num">
                    Error rate
                  </th>
                  <th scope="col" className="num">
                    p95
                  </th>
                  <th scope="col">Score</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {runs.map(run => {
                  const result = project.byId.get(run.id);
                  return (
                    <tr key={run.id} aria-current={focus?.id === run.id ? 'true' : undefined}>
                      <td className="cell-lead">
                        <div className="cell-main">
                          <Link to={`/runs?runId=${encodeURIComponent(run.id)}`} replace keepScroll={false} className="cell-link">
                            {run.envelope?.name ?? 'Test run'}
                          </Link>
                          <span className="mono">{hostOf(run.targetBaseUrl)}</span>
                        </div>
                      </td>
                      <td data-label="Status">
                        <RunStatus status={run.status} />
                      </td>
                      <td data-label="Started">
                        <time dateTime={run.startedAt ?? run.requestedAt}>{fmtRelative(run.startedAt ?? run.requestedAt)}</time>
                      </td>
                      <td className="num" data-label="Requests">
                        {fmtInt(run.result?.totalRequests ?? run.progress?.totalRequests)}
                      </td>
                      <td className="num" data-label="Error rate">
                        {fmtPct(errorRateOf(run))}
                      </td>
                      <td className="num" data-label="p95">
                        {fmtMs(run.result?.p95LatencyMs)}
                      </td>
                      <td data-label="Score">
                        {result && isNum(result.score) ? (
                          <span className="score-cell">
                            <span className="score-num">{result.score}</span>
                            <Verdict score={result.score} label={result.readinessLabel} />
                          </span>
                        ) : (
                          <span className="muted">Not scored</span>
                        )}
                      </td>
                      <td className="actions">
                        {run.status === 'completed' ? (
                          <Link to={`/reports?runId=${encodeURIComponent(run.id)}`} className="btn btn--sm">
                            Report
                          </Link>
                        ) : (
                          <Button size="sm" variant="ghost" onClick={() => select(run.id)}>
                            View
                          </Button>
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
