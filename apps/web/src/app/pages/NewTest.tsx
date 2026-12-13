import type { TestPlan } from '@proofscale/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { errorMessage } from '../../lib/format';
import { clearPendingTarget, peekPendingTarget } from '../../lib/pendingTarget';
import { Link, useRouter } from '../../lib/router';
import { Button } from '../../ui/Button';
import { LoadingBlock, Notice } from '../../ui/Feedback';
import { testExecApi } from '../../utils/api';
import { trpc } from '../../utils/trpc';
import { ProductionDialog } from '../components/ProductionDialog';
import { useCan, useWorkspace } from '../context';
import { useRefreshExec, useTargets } from '../data';
import { draftFromPlan, initialDraft, STEPS, stepOf, toPayload, validate, type Draft, type Errors, type RequestDraft } from './new-test/draft';
import { Envelope } from './new-test/Envelope';
import { LoadStep } from './new-test/LoadStep';
import { RequestsStep } from './new-test/RequestsStep';
import { ReviewStep } from './new-test/ReviewStep';
import { Stepper } from './new-test/Stepper';
import { TargetStep } from './new-test/TargetStep';

/**
 * The four-step plan builder. Draft state and the save, approve and run flow
 * live here; each step's fields are in ./new-test.
 */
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
  const shown = (key: string): string | undefined => (errors[key] && liveErrors[key]) || undefined;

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
              <TargetStep
                draft={draft}
                update={update}
                shown={shown}
                errors={errors}
                knownTargets={knownTargets}
                needsAuthorization={needsAuthorization}
              />
            )}
            {step === 1 && (
              <RequestsStep draft={draft} update={update} updateRequest={updateRequest} shown={shown} errors={errors} liveErrors={liveErrors} />
            )}
            {step === 2 && <LoadStep draft={draft} update={update} updateLoad={updateLoad} shown={shown} />}
            {step === 3 && <ReviewStep draft={draft} liveErrors={liveErrors} halted={halted} goTo={goTo} />}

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
