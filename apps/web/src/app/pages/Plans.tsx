import type { TestPlan } from '@proofscale/shared';
import { Archive, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { errorMessage, fmtRelative, fmtSeconds, hostOf } from '../../lib/format';
import { Link, useRouter } from '../../lib/router';
import { Button, IconButton } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Empty, LoadingBlock, Notice } from '../../ui/Feedback';
import { testExecApi } from '../../utils/api';
import { trpc } from '../../utils/trpc';
import { ProductionDialog } from '../components/ProductionDialog';
import { useCan, useWorkspace } from '../context';
import { usePlans, useRefreshExec } from '../data';
import { Schedules } from './Schedules';

function PlansTable({ saved }: { saved?: string }) {
  const { projectId, isDemo } = useWorkspace();
  const can = useCan();
  const { navigate } = useRouter();
  const plansQuery = usePlans(projectId);
  const refresh = useRefreshExec(projectId);
  const killSwitch = trpc.system.killSwitchStatus.useQuery(undefined, { refetchInterval: 30_000 });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [archiving, setArchiving] = useState<TestPlan | null>(null);
  // runCount is set once the server says the plan has runs that would go with it.
  const [deleting, setDeleting] = useState<{ plan: TestPlan; runCount?: number } | null>(null);
  const [production, setProduction] = useState<TestPlan | null>(null);
  const plans = [...(plansQuery.data ?? [])].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const savedPlan = saved ? plans.find(plan => plan.id === saved) : undefined;
  const halted = !!killSwitch.data?.enabled;

  const act = async (plan: TestPlan, work: () => Promise<unknown>, success?: string) => {
    setBusyId(plan.id);
    setNotice(null);
    try {
      await work();
      refresh();
      if (success) setNotice({ tone: 'ok', text: success });
    } catch (err) {
      setNotice({ tone: 'bad', text: errorMessage(err, 'That did not work. Try again.') });
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (plan: TestPlan, withRuns: boolean) => {
    setBusyId(plan.id);
    setNotice(null);
    try {
      const result = await testExecApi.deletePlan(plan.id, withRuns);
      if (result.deleted) {
        setDeleting(null);
        refresh();
        setNotice({
          tone: 'ok',
          text: result.runsDeleted
            ? `“${plan.name}” and ${result.runsDeleted} run${result.runsDeleted === 1 ? '' : 's'} were deleted.`
            : `“${plan.name}” was deleted.`,
        });
      } else if (result.activeRuns > 0) {
        setDeleting(null);
        setNotice({ tone: 'bad', text: result.message });
      } else {
        setDeleting({ plan, runCount: result.runCount });
      }
    } catch (err) {
      setDeleting(null);
      setNotice({ tone: 'bad', text: errorMessage(err, 'The plan was not deleted. Try again.') });
    } finally {
      setBusyId(null);
    }
  };

  const run = async (plan: TestPlan, confirmProduction = false) => {
    if (plan.environment === 'production' && !confirmProduction) {
      setProduction(plan);
      return;
    }
    setBusyId(plan.id);
    try {
      const { runId } = await testExecApi.startRun(plan.id, confirmProduction);
      setProduction(null);
      refresh();
      navigate(`/runs?runId=${encodeURIComponent(runId)}`);
    } catch (err) {
      setProduction(null);
      setNotice({ tone: 'bad', text: errorMessage(err, 'The run could not be started.') });
    } finally {
      setBusyId(null);
    }
  };

  if (plansQuery.isLoading) return <LoadingBlock label="Loading plans" />;
  if (plansQuery.isError) {
    return (
      <Notice tone="bad" title="Plans could not be loaded." actions={<Button size="sm" onClick={() => void plansQuery.refetch()}>Try again</Button>}>
        {errorMessage(plansQuery.error, 'The API did not respond.')}
      </Notice>
    );
  }

  return (
    <section aria-labelledby="plans-title" className="page-section">
      <h2 id="plans-title" className="sr-only">
        Plans
      </h2>
      {savedPlan && !notice && (
        <Notice tone="ok" live>
          Saved “{savedPlan.name}” as a draft. Approve it when you are ready to run it.
        </Notice>
      )}
      {notice && (
        <Notice tone={notice.tone} onDismiss={() => setNotice(null)} live>
          {notice.text}
        </Notice>
      )}
      {halted && <Notice tone="bad">Testing is halted by the kill switch, so plans cannot run right now.</Notice>}

      {!plans.length ? (
        <div className="panel">
          <Empty
            title="No plans yet"
            action={
              can('editTestPlans') ? (
                <Link to="/plans/new" className="btn btn--primary">
                  Create your first test
                </Link>
              ) : undefined
            }
          >
            A plan holds the address, the requests, and the load and limits for a test.
          </Empty>
        </div>
      ) : (
        <div className="panel table-wrap">
          <table className="table table--stack">
            <thead>
              <tr>
                <th scope="col">Plan</th>
                <th scope="col">Status</th>
                <th scope="col">Load</th>
                <th scope="col" className="num">
                  Requests
                </th>
                <th scope="col">Updated</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {plans.map(plan => {
                const busy = busyId === plan.id;
                const enabled = plan.requests.filter(request => request.enabled).length;
                return (
                  <tr key={plan.id} aria-current={plan.id === saved ? 'true' : undefined}>
                    <td className="cell-lead">
                      <div className="cell-main">
                        {can('editTestPlans') ? (
                          <Link to={`/plans/new?planId=${encodeURIComponent(plan.id)}`} className="cell-link">
                            {plan.name}
                          </Link>
                        ) : (
                          <strong>{plan.name}</strong>
                        )}
                        <span className="mono">{hostOf(plan.targetBaseUrl)}</span>
                      </div>
                    </td>
                    <td data-label="Status">
                      <span className="score-cell">
                        <span className={`tag${plan.status === 'approved' ? ' tag--accent' : ''}`}>{plan.status === 'approved' ? 'Approved' : 'Draft'}</span>
                        {plan.environment === 'production' && <span className="tag tag--prod">production</span>}
                      </span>
                    </td>
                    <td data-label="Load" className="mono">
                      {plan.virtualUsers} users · {fmtSeconds(plan.durationSeconds)} · {plan.maxRequestsPerSecond} req/s
                    </td>
                    <td className="num" data-label="Requests">
                      {enabled}
                      {enabled < plan.requests.length ? ` of ${plan.requests.length}` : ''}
                    </td>
                    <td data-label="Updated">
                      <time dateTime={plan.updatedAt}>{fmtRelative(plan.updatedAt)}</time>
                    </td>
                    <td className="actions">
                      <span className="row-actions">
                        {plan.status === 'approved' ? (
                          <>
                            {can('createRuns') && (
                              <Button size="sm" variant="primary" disabled={busy || halted || isDemo} onClick={() => void run(plan)}>
                                <Play size={14} aria-hidden="true" />
                                Run
                              </Button>
                            )}
                            {can('editTestPlans') && (
                              <Link to={`/plans?view=schedules&new=${encodeURIComponent(plan.id)}`} className="btn btn--sm">
                                Schedule
                              </Link>
                            )}
                          </>
                        ) : (
                          can('editTestPlans') && (
                            <Button
                              size="sm"
                              disabled={busy || isDemo}
                              onClick={() =>
                                void act(plan, () => testExecApi.approvePlan(plan.id), `“${plan.name}” is approved and can run.`)
                              }
                            >
                              Approve
                            </Button>
                          )
                        )}
                        {can('editTestPlans') && (
                          <>
                            <IconButton label={`Archive ${plan.name}`} disabled={busy || isDemo} onClick={() => setArchiving(plan)}>
                              <Archive size={16} />
                            </IconButton>
                            <IconButton label={`Delete ${plan.name}`} disabled={busy || isDemo} onClick={() => setDeleting({ plan })}>
                              <Trash2 size={16} />
                            </IconButton>
                          </>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={!!archiving}
        onClose={() => setArchiving(null)}
        role="alertdialog"
        title="Archive this plan?"
        description={archiving ? `“${archiving.name}” leaves this list and can no longer run. Reports from its earlier runs stay.` : undefined}
        actions={
          <>
            <Button variant="ghost" onClick={() => setArchiving(null)}>
              Keep plan
            </Button>
            <Button
              variant="danger"
              disabled={!!busyId}
              onClick={() => {
                const plan = archiving;
                if (!plan) return;
                setArchiving(null);
                void act(plan, () => testExecApi.updatePlan(plan.id, { archive: true }), `“${plan.name}” was archived.`);
              }}
            >
              Archive plan
            </Button>
          </>
        }
      />
      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        role="alertdialog"
        title={deleting?.runCount ? `Also delete ${deleting.runCount} run${deleting.runCount === 1 ? '' : 's'}?` : 'Delete this plan?'}
        description={
          !deleting
            ? undefined
            : deleting.runCount
              ? `“${deleting.plan.name}” has ${deleting.runCount} run${deleting.runCount === 1 ? '' : 's'}. Deleting the plan deletes ${deleting.runCount === 1 ? 'that run and its report' : 'those runs and their reports'} too, and it cannot be undone. Archive the plan instead to keep them.`
              : `“${deleting.plan.name}” is removed for good. This cannot be undone.`
        }
        actions={
          <>
            {deleting?.runCount ? (
              <Button
                variant="ghost"
                disabled={!!busyId}
                onClick={() => {
                  const plan = deleting.plan;
                  setDeleting(null);
                  void act(plan, () => testExecApi.updatePlan(plan.id, { archive: true }), `“${plan.name}” was archived. Its reports stay.`);
                }}
              >
                Archive instead
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => setDeleting(null)}>
                Keep plan
              </Button>
            )}
            <Button variant="danger" disabled={!!busyId} onClick={() => deleting && void remove(deleting.plan, !!deleting.runCount)}>
              {busyId ? 'Deleting…' : deleting?.runCount ? `Delete plan and ${deleting.runCount} run${deleting.runCount === 1 ? '' : 's'}` : 'Delete plan'}
            </Button>
          </>
        }
      />
      <ProductionDialog plan={production} starting={!!busyId} onClose={() => setProduction(null)} onConfirm={() => production && void run(production, true)} />
    </section>
  );
}

export function Plans({ params }: { params: Record<string, string> }) {
  const { projectName } = useWorkspace();
  const can = useCan();
  const view = params.view === 'schedules' ? 'schedules' : 'plans';
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Plans</h1>
          <p>Saved tests for {projectName}. A plan must be approved before it can run or be scheduled.</p>
        </div>
        {can('editTestPlans') && (
          <div className="page-head__actions">
            <Link to="/plans/new" className="btn btn--primary">
              New test
            </Link>
          </div>
        )}
      </header>
      <nav className="subnav" aria-label="Plans sections">
        <Link to="/plans" replace keepScroll aria-current={view === 'plans' ? 'page' : undefined}>
          Plans
        </Link>
        <Link to="/plans?view=schedules" replace keepScroll aria-current={view === 'schedules' ? 'page' : undefined}>
          Schedules
        </Link>
      </nav>
      {view === 'plans' ? <PlansTable saved={params.saved} /> : <Schedules params={params} />}
    </div>
  );
}
