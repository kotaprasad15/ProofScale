import { Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { errorMessage, fmtDate, hostOf, isNum } from '../../lib/format';
import { normaliseTargetUrl, savePendingTarget } from '../../lib/pendingTarget';
import { Link, useRouter } from '../../lib/router';
import { Button, IconButton } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Empty, LoadingBlock, Notice, Verdict } from '../../ui/Feedback';
import { Checkbox, SelectField, TextField } from '../../ui/Field';
import { trpc } from '../../utils/trpc';
import { useCan, useWorkspace } from '../context';
import { useProjectRuns, useTargets, type Target } from '../data';

const ENVIRONMENTS = [
  { value: 'staging', label: 'Staging' },
  { value: 'production', label: 'Production' },
  { value: 'testing', label: 'Testing' },
  { value: 'development', label: 'Development' },
] as const;

type Environment = (typeof ENVIRONMENTS)[number]['value'];

function authorizationLabel(status: string | null | undefined) {
  if (status === 'verified') return { text: 'Confirmed', className: 'tag tag--accent' };
  if (status === 'rejected') return { text: 'Rejected', className: 'tag tag--prod' };
  return { text: 'Pending', className: 'tag' };
}

function AddTargetDialog({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (url: string) => void }) {
  const { projectId } = useWorkspace();
  const utils = trpc.useUtils();
  const [baseUrl, setBaseUrl] = useState('');
  const [healthUrl, setHealthUrl] = useState('');
  const [environment, setEnvironment] = useState<Environment>('staging');
  const [acknowledged, setAcknowledged] = useState(false);
  const [errors, setErrors] = useState<{ baseUrl?: string; healthUrl?: string; acknowledged?: string; form?: string }>({});
  const create = trpc.targets.create.useMutation();

  useEffect(() => {
    if (!open) return;
    setBaseUrl('');
    setHealthUrl('');
    setEnvironment('staging');
    setAcknowledged(false);
    setErrors({});
  }, [open]);

  const submit = async () => {
    const next: typeof errors = {};
    const url = normaliseTargetUrl(baseUrl);
    const health = healthUrl.trim() ? normaliseTargetUrl(healthUrl) : null;
    if (!url) next.baseUrl = 'Enter a full address, such as https://api.example.com.';
    if (healthUrl.trim() && !health) next.healthUrl = 'Enter a full address, or leave this empty.';
    if (!acknowledged) next.acknowledged = 'Confirm that you are allowed to test this address.';
    setErrors(next);
    if (Object.keys(next).length) return;
    try {
      await create.mutateAsync({ projectId, baseUrl: url!, healthUrl: health ?? undefined, environment, authorizationAcknowledged: true });
      await utils.targets.listByProject.invalidate({ projectId });
      onAdded(url!);
    } catch (err) {
      setErrors({ form: errorMessage(err, 'The target could not be added.') });
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add a target"
      description="Register an address once. Ratecap rejects private, reserved and internal addresses."
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={create.isPending} onClick={() => void submit()}>
            {create.isPending ? 'Adding…' : 'Add target'}
          </Button>
        </>
      }
    >
      <form
        className="form-stack"
        onSubmit={event => {
          event.preventDefault();
          void submit();
        }}
      >
        <TextField
          label="Base address"
          mono
          value={baseUrl}
          placeholder="https://api.example.com"
          inputMode="url"
          spellCheck={false}
          autoCapitalize="off"
          error={errors.baseUrl}
          onChange={event => setBaseUrl(event.target.value)}
        />
        <TextField
          label="Health check address"
          optional
          mono
          value={healthUrl}
          placeholder="https://api.example.com/health"
          inputMode="url"
          spellCheck={false}
          autoCapitalize="off"
          hint="Shown in reports as part of readiness hygiene."
          error={errors.healthUrl}
          onChange={event => setHealthUrl(event.target.value)}
        />
        <SelectField label="Environment" value={environment} onChange={event => setEnvironment(event.target.value as Environment)}>
          {ENVIRONMENTS.map(item => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </SelectField>
        <div className="field">
          <Checkbox
            checked={acknowledged}
            onChange={event => setAcknowledged(event.target.checked)}
            aria-invalid={errors.acknowledged ? true : undefined}
            label="My organization owns this API or has written permission to load-test it"
            description="Your confirmation is stored with the target."
          />
          {errors.acknowledged && (
            <p className="field__error" role="alert">
              {errors.acknowledged}
            </p>
          )}
        </div>
        {errors.form && <Notice tone="bad">{errors.form}</Notice>}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

export function Targets({ params }: { params: Record<string, string> }) {
  const { projectId, projectName, isDemo } = useWorkspace();
  const can = useCan();
  const { navigate } = useRouter();
  const utils = trpc.useUtils();
  const targets = useTargets(projectId);
  const project = useProjectRuns(projectId);
  const remove = trpc.targets.delete.useMutation();
  const [adding, setAdding] = useState(params.add === '1');
  const [deleting, setDeleting] = useState<Target | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);

  useEffect(() => {
    if (params.add === '1') setAdding(true);
  }, [params.add]);

  const latest = useMemo(() => {
    const map = new Map<string, { score: number | null; label: string | null; runs: number; id: string }>();
    for (const run of project.runs) {
      if (!run.targetId) continue;
      const entry = map.get(run.targetId);
      if (entry) entry.runs += 1;
      else map.set(run.targetId, { score: run.status === 'completed' ? run.score : null, label: run.readinessLabel, runs: 1, id: run.id });
    }
    return map;
  }, [project.runs]);

  const closeAdd = () => {
    setAdding(false);
    if (params.add) navigate('/targets', { replace: true, keepScroll: true });
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const target = deleting;
    try {
      await remove.mutateAsync({ id: target.id, projectId });
      await utils.targets.listByProject.invalidate({ projectId });
      void utils.runs.listByProject.invalidate({ projectId });
      setNotice({ tone: 'ok', text: `${hostOf(target.baseUrl)} was deleted.` });
    } catch (err) {
      setNotice({ tone: 'bad', text: errorMessage(err, 'The target could not be deleted.') });
    } finally {
      setDeleting(null);
    }
  };

  const list = targets.data ?? [];
  const deletingRuns = deleting ? latest.get(deleting.id)?.runs ?? 0 : 0;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Targets</h1>
          <p>The addresses {projectName} tests. Each is registered once, with your confirmation that you are allowed to test it.</p>
        </div>
        {can('manageTargets') && (
          <div className="page-head__actions">
            <Button variant="primary" disabled={isDemo} onClick={() => setAdding(true)}>
              Add target
            </Button>
          </div>
        )}
      </header>

      {isDemo && <Notice>The demo is read-only, so targets cannot be added or deleted here.</Notice>}
      {notice && (
        <Notice tone={notice.tone} onDismiss={() => setNotice(null)} live>
          {notice.text}
        </Notice>
      )}

      {targets.isLoading ? (
        <LoadingBlock label="Loading targets" />
      ) : targets.isError ? (
        <Notice tone="bad" title="Targets could not be loaded.">
          {targets.error.message}
        </Notice>
      ) : !list.length ? (
        <div className="panel">
          <Empty
            title="No targets yet"
            action={
              can('manageTargets') && !isDemo ? (
                <Button variant="primary" onClick={() => setAdding(true)}>
                  Add your first target
                </Button>
              ) : undefined
            }
          >
            A target is the base address of an API you are allowed to test, such as https://api.example.com.
          </Empty>
        </div>
      ) : (
        <div className="panel table-wrap">
          <table className="table table--stack">
            <thead>
              <tr>
                <th scope="col">Address</th>
                <th scope="col">Environment</th>
                <th scope="col">Permission</th>
                <th scope="col">Latest score</th>
                <th scope="col">Added</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map(target => {
                const auth = authorizationLabel(target.authorizationStatus);
                const last = latest.get(target.id);
                return (
                  <tr key={target.id}>
                    <td className="cell-lead">
                      <div className="cell-main">
                        <strong className="mono">{hostOf(target.baseUrl)}</strong>
                        {target.healthUrl && <span className="mono">Health: {target.healthUrl.replace(target.baseUrl, '') || '/'}</span>}
                      </div>
                    </td>
                    <td data-label="Environment">
                      <span className={`tag${target.environment === 'production' ? ' tag--prod' : ''}`}>{target.environment}</span>
                    </td>
                    <td data-label="Permission">
                      <span className={auth.className}>{auth.text}</span>
                    </td>
                    <td data-label="Latest score">
                      {last && isNum(last.score) ? (
                        <Link to={`/reports?runId=${encodeURIComponent(last.id)}`} className="score-cell cell-link">
                          <span className="score-num">{last.score}</span>
                          <Verdict score={last.score} label={last.label} />
                        </Link>
                      ) : (
                        <span className="muted">Not run yet</span>
                      )}
                    </td>
                    <td data-label="Added">{fmtDate(target.createdAt)}</td>
                    <td className="actions">
                      <span className="row-actions">
                        {can('editTestPlans') && (
                          <Button
                            size="sm"
                            onClick={() => {
                              savePendingTarget(target.baseUrl);
                              navigate('/plans/new');
                            }}
                          >
                            New test
                          </Button>
                        )}
                        {can('manageTargets') && (
                          <IconButton label={`Delete ${hostOf(target.baseUrl)}`} disabled={isDemo} onClick={() => setDeleting(target)}>
                            <Trash2 size={16} />
                          </IconButton>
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

      <AddTargetDialog
        open={adding}
        onClose={closeAdd}
        onAdded={url => {
          closeAdd();
          setNotice({ tone: 'ok', text: `${hostOf(url)} was added. Create a test for it when you are ready.` });
        }}
      />

      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        role="alertdialog"
        title={deleting ? `Delete ${hostOf(deleting.baseUrl)}?` : 'Delete target?'}
        description={
          deletingRuns
            ? `This also deletes the ${deletingRuns} ${deletingRuns === 1 ? 'run' : 'runs'} recorded against it, with their reports and share links. This cannot be undone.`
            : 'No runs are recorded against it yet. This cannot be undone.'
        }
        actions={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Keep target
            </Button>
            <Button variant="danger" disabled={remove.isPending} onClick={() => void confirmDelete()}>
              {remove.isPending ? 'Deleting…' : deletingRuns ? 'Delete target and reports' : 'Delete target'}
            </Button>
          </>
        }
      />
    </div>
  );
}
