import { useEffect, useState } from 'react';
import { errorMessage, fmtDate, fmtMs, fmtPct, fmtRatioPct, isNum } from '../../../lib/format';
import { HARD_CAP_ERROR_RATE_PERCENT, HARD_CAP_SCORE } from '../../../lib/readiness';
import { Link, useRouter } from '../../../lib/router';
import { Button } from '../../../ui/Button';
import { Dialog } from '../../../ui/Dialog';
import { Empty, LoadingBlock, Notice } from '../../../ui/Feedback';
import { SelectField, Switch, TextField } from '../../../ui/Field';
import { trpc } from '../../../utils/trpc';
import { useCan, useWorkspace } from '../../context';

function NewVersion({ planId, onDone }: { planId: string; onDone: (text: string) => void }) {
  const { projectId, isDemo } = useWorkspace();
  const create = trpc.policies.createDraft.useMutation();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('Release gate');
  const [minScore, setMinScore] = useState('75');
  const [maxP95, setMaxP95] = useState('');
  const [maxError, setMaxError] = useState('1');
  const [failOnHardCap, setFailOnHardCap] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    const score = Number(minScore);
    if (!name.trim()) return setError('Name this policy.');
    if (minScore && (!Number.isInteger(score) || score < 0 || score > 100)) return setError('Use a whole-number score from 0 to 100.');
    if (maxP95 && (!Number.isInteger(Number(maxP95)) || Number(maxP95) < 0)) return setError('Use a whole number of milliseconds for p95.');
    if (maxError && (!Number.isFinite(Number(maxError)) || Number(maxError) < 0 || Number(maxError) > 100)) return setError('Use an error rate from 0 to 100%.');
    try {
      await create.mutateAsync({
        projectId,
        testPlanId: planId,
        name: name.trim(),
        minimumScore: minScore ? score : undefined,
        maximumP95Ms: maxP95 ? Number(maxP95) : undefined,
        maximumErrorRatePercent: maxError ? Number(maxError) : undefined,
        failOnHardCap,
      });
      setOpen(false);
      onDone(`Draft “${name.trim()}” saved. Activate it to start checking runs against it.`);
    } catch (err) {
      setError(errorMessage(err, 'The policy could not be saved.'));
    }
  };

  return (
    <>
      <Button variant="primary" size="sm" disabled={isDemo} onClick={() => setOpen(true)}>
        New version
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="New policy version"
        description="Saved as a draft. Runs are checked against it only after you activate it."
        actions={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={create.isPending} onClick={() => void submit()}>
              {create.isPending ? 'Saving…' : 'Save draft'}
            </Button>
          </>
        }
      >
        <div className="form-stack">
          <TextField label="Name" value={name} maxLength={100} onChange={event => setName(event.target.value)} />
          <div className="form-grid">
            <TextField label="Lowest score" optional mono inputMode="numeric" value={minScore} hint="0 to 100" onChange={event => setMinScore(event.target.value)} />
            <TextField label="Highest p95" optional mono inputMode="numeric" addon="ms" value={maxP95} onChange={event => setMaxP95(event.target.value)} />
            <TextField label="Highest error rate" optional mono inputMode="decimal" addon="%" value={maxError} onChange={event => setMaxError(event.target.value)} />
          </div>
          <Switch
            label={`Fail when the score is capped at ${HARD_CAP_SCORE}`}
            description={`The cap applies when more than ${HARD_CAP_ERROR_RATE_PERCENT}% of requests fail.`}
            checked={failOnHardCap}
            onChange={event => setFailOnHardCap(event.target.checked)}
          />
          {error && <Notice tone="bad">{error}</Notice>}
        </div>
      </Dialog>
    </>
  );
}

function Baseline({ planId }: { planId: string }) {
  const utils = trpc.useUtils();
  const can = useCan();
  const { isDemo } = useWorkspace();
  const baseline = trpc.baselines.getActive.useQuery({ testPlanId: planId });
  const revoke = trpc.baselines.revoke.useMutation();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const data = baseline.data as null | { runId: string; promotedAt: string; run?: { score?: number | null; summaryMetrics?: { p95Ms?: number; errorRate?: number } | null } };

  return (
    <section className="panel settings-card" aria-labelledby="baseline-title">
      <div className="panel__head">
        <h2 id="baseline-title">Baseline</h2>
        <p>New runs of this plan are compared with it.</p>
      </div>
      {baseline.isLoading ? (
        <LoadingBlock label="Loading baseline" />
      ) : !data ? (
        <p className="panel__body muted">No baseline yet. Open a completed report for this plan and choose Make baseline.</p>
      ) : (
        <div className="panel__body form-stack">
          <dl className="figures">
            <div className="figure">
              <dt>Score</dt>
              <dd>{isNum(data.run?.score) ? data.run!.score : '—'}</dd>
            </div>
            <div className="figure">
              <dt>p95</dt>
              <dd>{fmtMs(data.run?.summaryMetrics?.p95Ms)}</dd>
            </div>
            <div className="figure">
              <dt>Errors</dt>
              <dd>{fmtRatioPct(data.run?.summaryMetrics?.errorRate)}</dd>
            </div>
          </dl>
          <div className="settings-row">
            <p className="muted">
              Set on {fmtDate(data.promotedAt)} from{' '}
              <Link to={`/reports?runId=${encodeURIComponent(data.runId)}`} className="text-link">
                this report
              </Link>
              .
            </p>
            {can('editTestPlans') && (
              <Button size="sm" variant="quiet-danger" disabled={isDemo} onClick={() => setConfirm(true)}>
                Stop using it
              </Button>
            )}
          </div>
          {error && <Notice tone="bad">{error}</Notice>}
        </div>
      )}
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        role="alertdialog"
        title="Stop using this baseline?"
        description="New runs of this plan will not be compared with anything until you make another report the baseline. Past reports keep their comparisons."
        actions={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              disabled={revoke.isPending}
              onClick={async () => {
                setError(null);
                try {
                  await revoke.mutateAsync({ planId });
                  void utils.baselines.getActive.invalidate({ testPlanId: planId });
                } catch (err) {
                  setError(errorMessage(err, 'The baseline could not be removed.'));
                } finally {
                  setConfirm(false);
                }
              }}
            >
              Stop using baseline
            </Button>
          </>
        }
      />
    </section>
  );
}

export function PolicySection({ params }: { params: Record<string, string> }) {
  const { projectId, isDemo } = useWorkspace();
  const can = useCan();
  const { navigate } = useRouter();
  const utils = trpc.useUtils();
  const plans = trpc.testPlans.listByProject.useQuery({ projectId });
  const planList = plans.data ?? [];
  const planId = params.plan && planList.some(plan => plan.id === params.plan) ? params.plan : planList[0]?.id;
  const policies = trpc.policies.list.useQuery({ projectId, testPlanId: planId ?? '' }, { enabled: !!planId });
  const activate = trpc.policies.activateVersion.useMutation();
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  useEffect(() => setMessage(null), [planId]);

  if (plans.isLoading) return <LoadingBlock label="Loading plans" />;
  if (!planList.length) {
    return (
      <div className="panel">
        <Empty
          title="No plans yet"
          action={
            can('editTestPlans') ? (
              <Link to="/plans/new" className="btn btn--sm">
                Create a test
              </Link>
            ) : undefined
          }
        >
          A release policy belongs to a plan. Create one first.
        </Empty>
      </div>
    );
  }

  const versions = [...(policies.data ?? [])].sort((a, b) => (b.version ?? 0) - (a.version ?? 0));

  return (
    <div className="settings-stack">
      <section className="panel settings-card" aria-labelledby="policy-title">
        <div className="panel__head">
          <h2 id="policy-title">Release policy</h2>
          {can('editTestPlans') && planId && (
            <NewVersion
              planId={planId}
              onDone={text => {
                setMessage({ tone: 'ok', text });
                void utils.policies.list.invalidate();
              }}
            />
          )}
        </div>
        <div className="panel__body form-stack">
          <p className="muted">A policy turns a report into a pass or fail for release. Each plan has its own, and every change is kept as a version.</p>
          <SelectField
            label="Plan"
            value={planId}
            onChange={event => navigate(`/settings?section=policy&plan=${encodeURIComponent(event.target.value)}`, { replace: true, keepScroll: true })}
          >
            {planList.map(plan => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </SelectField>
          {message && (
            <Notice tone={message.tone} onDismiss={() => setMessage(null)} live>
              {message.text}
            </Notice>
          )}
          {policies.isLoading ? (
            <LoadingBlock label="Loading policies" />
          ) : !versions.length ? (
            <p className="muted">No policy for this plan yet, so its reports carry no pass or fail.</p>
          ) : (
            <ul className="versions">
              {versions.map(policy => (
                <li key={policy.id} className={`versions__item${policy.status === 'active' ? ' is-active' : ''}`}>
                  <div className="cell-main">
                    <strong>
                      {policy.name} <span className="mono muted">v{policy.version}</span>
                    </strong>
                    <span className="mono">
                      {[
                        isNum(policy.minimumScore) ? `score ≥ ${policy.minimumScore}` : null,
                        isNum(policy.maximumP95Ms) ? `p95 ≤ ${fmtMs(policy.maximumP95Ms)}` : null,
                        isNum(policy.maximumErrorRatePercent) ? `errors ≤ ${fmtPct(policy.maximumErrorRatePercent)}` : null,
                        policy.failOnHardCap ? `fails at the ${HARD_CAP_SCORE} cap` : null,
                      ]
                        .filter(Boolean)
                        .join(', ') || 'No rules'}
                    </span>
                  </div>
                  {policy.status === 'active' ? (
                    <span className="tag tag--accent">Active</span>
                  ) : policy.status === 'draft' && can('editTestPlans') ? (
                    <Button
                      size="sm"
                      disabled={activate.isPending || isDemo}
                      onClick={async () => {
                        setMessage(null);
                        try {
                          await activate.mutateAsync({ id: policy.id, testPlanId: planId! });
                          void utils.policies.list.invalidate();
                          setMessage({ tone: 'ok', text: `Version ${policy.version} is now active.` });
                        } catch (err) {
                          setMessage({ tone: 'bad', text: errorMessage(err, 'The policy could not be activated.') });
                        }
                      }}
                    >
                      Activate
                    </Button>
                  ) : (
                    <span className="tag">{policy.status === 'draft' ? 'Draft' : 'Archived'}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      {planId && <Baseline planId={planId} />}
    </div>
  );
}
