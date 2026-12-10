import { Fragment, useEffect, useMemo, useState } from 'react';
import { errorMessage, fmtDateTime, fmtRelative } from '../../lib/format';
import { Link, useRouter } from '../../lib/router';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Empty, LoadingBlock, Notice, RunStatus } from '../../ui/Feedback';
import { Choice, SelectField, TextAreaField, TextField } from '../../ui/Field';
import { trpc } from '../../utils/trpc';
import { useCan, useWorkspace } from '../context';

const CRON_PRESETS = [
  { label: 'Every hour', cron: '0 * * * *' },
  { label: 'Every 6 hours', cron: '0 */6 * * *' },
  { label: 'Every day at 09:00', cron: '0 9 * * *' },
  { label: 'Weekdays at 09:00', cron: '0 9 * * 1-5' },
  { label: 'Mondays at 09:00', cron: '0 9 * * 1' },
];

const FALLBACK_ZONES = ['UTC', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Tokyo', 'Asia/Singapore', 'Australia/Sydney'];

function timeZones(current: string) {
  let zones: string[] = FALLBACK_ZONES;
  try {
    const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone');
    if (supported?.length) zones = ['UTC', ...supported.filter(zone => zone !== 'UTC')];
  } catch {
    /* Older browsers get the short list. */
  }
  return zones.includes(current) ? zones : [current, ...zones];
}

function statusLabel(status: string) {
  switch (status) {
    case 'active':
      return 'Active';
    case 'paused':
      return 'Paused';
    case 'cancelled':
      return 'Cancelled';
    case 'completed':
      return 'Finished';
    case 'expired':
      return 'Expired';
    default:
      return status;
  }
}

function NewScheduleDialog({
  open,
  initialPlanId,
  onClose,
  onCreated,
}: {
  open: boolean;
  initialPlanId?: string;
  onClose: () => void;
  onCreated: (name: string) => void;
}) {
  const { projectId } = useWorkspace();
  const utils = trpc.useUtils();
  const plansQuery = trpc.testPlans.listByProject.useQuery({ projectId }, { enabled: open });
  const approved = useMemo(
    () => (plansQuery.data ?? []).filter(plan => !('planStatus' in plan) || !plan.planStatus || plan.planStatus === 'approved'),
    [plansQuery.data],
  );
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [name, setName] = useState('');
  const [planId, setPlanId] = useState('');
  const [type, setType] = useState<'recurring' | 'one_time'>('recurring');
  const [preset, setPreset] = useState(CRON_PRESETS[3].cron);
  const [cron, setCron] = useState(CRON_PRESETS[3].cron);
  const [runAt, setRunAt] = useState('');
  const [timezone, setTimezone] = useState(localZone);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const zones = useMemo(() => timeZones(localZone), [localZone]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPlanId(initialPlanId ?? '');
  }, [open, initialPlanId]);

  useEffect(() => {
    if (open && !planId && approved.length) setPlanId(approved[0].id);
  }, [open, planId, approved]);

  const plan = approved.find(item => item.id === planId);
  useEffect(() => {
    if (plan && !name) setName(`${plan.name}, on a schedule`);
  }, [plan, name]);

  const runAtIso = runAt ? new Date(runAt).toISOString() : undefined;
  const previewReady = type === 'recurring' ? !!cron.trim() : !!runAtIso;
  const preview = trpc.schedules.previewNextRun.useQuery(
    { scheduleType: type, cronExpression: type === 'recurring' ? cron.trim() : undefined, runAt: type === 'one_time' ? runAtIso : undefined, timezone },
    { enabled: open && previewReady, retry: false },
  );

  const create = trpc.schedules.create.useMutation({
    onSuccess: () => {
      void utils.schedules.list.invalidate();
      onCreated(name.trim());
    },
    onError: err => setError(err.message || 'The schedule could not be created.'),
  });

  const submit = () => {
    setError(null);
    if (!planId) return setError('Choose an approved plan to run.');
    if (!name.trim()) return setError('Name the schedule.');
    if (type === 'recurring' && !cron.trim()) return setError('Choose how often it should run.');
    if (type === 'one_time' && !runAtIso) return setError('Choose when it should run.');
    create.mutate({
      projectId,
      testPlanId: planId,
      name: name.trim(),
      description: description.trim() || undefined,
      scheduleType: type,
      cronExpression: type === 'recurring' ? cron.trim() : undefined,
      runAt: type === 'one_time' ? runAtIso : undefined,
      timezone,
    });
  };

  const limitations = preview.data?.limitations ?? [];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      wide
      title="New schedule"
      description="The plan runs on its own at these times, with the same limits as a manual run."
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={create.isPending || !approved.length} onClick={submit}>
            {create.isPending ? 'Creating…' : 'Create schedule'}
          </Button>
        </>
      }
    >
      <div className="form-stack">
        {plansQuery.isLoading ? (
          <LoadingBlock label="Loading plans" />
        ) : !approved.length ? (
          <Notice title="No approved plans yet.">Approve a plan in Plans first; only approved plans can be scheduled.</Notice>
        ) : (
          <SelectField label="Plan" value={planId} onChange={event => setPlanId(event.target.value)}>
            {approved.map(item => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </SelectField>
        )}
        <TextField label="Schedule name" value={name} onChange={event => setName(event.target.value)} maxLength={120} />
        <div className="field">
          <span className="field__label" id="schedule-type">
            Repeats
          </span>
          <div className="choices choices--2" role="radiogroup" aria-labelledby="schedule-type">
            <Choice name="schedule-type" value="recurring" checked={type === 'recurring'} onChange={() => setType('recurring')} title="On a repeating schedule" />
            <Choice name="schedule-type" value="one_time" checked={type === 'one_time'} onChange={() => setType('one_time')} title="Once, at a set time" />
          </div>
        </div>
        {type === 'recurring' ? (
          <div className="form-grid">
            <SelectField
              label="How often"
              value={CRON_PRESETS.some(item => item.cron === preset) ? preset : 'custom'}
              onChange={event => {
                setPreset(event.target.value);
                if (event.target.value !== 'custom') setCron(event.target.value);
              }}
            >
              {CRON_PRESETS.map(item => (
                <option key={item.cron} value={item.cron}>
                  {item.label}
                </option>
              ))}
              <option value="custom">Custom (cron)</option>
            </SelectField>
            <TextField
              label="Cron expression"
              mono
              value={cron}
              hint="Five fields: minute, hour, day of month, month, weekday."
              spellCheck={false}
              onChange={event => {
                setCron(event.target.value);
                setPreset('custom');
              }}
            />
          </div>
        ) : (
          <TextField label="Run at" type="datetime-local" value={runAt} onChange={event => setRunAt(event.target.value)} hint="In your browser's local time." />
        )}
        <SelectField label="Time zone" value={timezone} onChange={event => setTimezone(event.target.value)}>
          {zones.map(zone => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </SelectField>
        <TextAreaField label="Notes" optional rows={2} maxLength={500} value={description} onChange={event => setDescription(event.target.value)} />
        {previewReady && preview.data && (
          <div className={`notice${limitations.length ? ' notice--bad' : ' notice--info'}`} role="status">
            <div>
              <strong>{preview.data.scheduleDescription}</strong>
              <p>
                {preview.data.nextRunAtLocal ? `Next run: ${preview.data.nextRunAtLocal} (${preview.data.timezone}).` : 'No future run is scheduled.'}
              </p>
              {limitations.map(item => (
                <p key={item}>{item}</p>
              ))}
            </div>
          </div>
        )}
        {error && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

function History({ scheduleId }: { scheduleId: string }) {
  const history = trpc.schedules.getHistory.useQuery({ scheduleId, limit: 10 });
  if (history.isLoading) return <LoadingBlock label="Loading history" />;
  if (history.isError) return <Notice tone="bad">{errorMessage(history.error, 'History could not be loaded.')}</Notice>;
  const items = history.data?.items ?? [];
  if (!items.length) return <p className="muted">No runs yet. The first one appears here after it is claimed.</p>;
  return (
    <ul className="history">
      {items.map(item => (
        <li key={item.id}>
          <time dateTime={item.scheduledFor} className="mono">
            {fmtDateTime(item.scheduledFor)}
          </time>
          {item.runStatus ? <RunStatus status={item.runStatus} /> : <span className="tag">{item.status}</span>}
          {item.runId && item.runStatus === 'completed' ? (
            <Link to={`/reports?runId=${encodeURIComponent(item.runId)}`} className="text-link">
              Report
            </Link>
          ) : item.runId ? (
            <Link to={`/runs?runId=${encodeURIComponent(item.runId)}`} className="text-link">
              Run
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function Schedules({ params }: { params: Record<string, string> }) {
  const { projectId, isDemo } = useWorkspace();
  const can = useCan();
  const { navigate } = useRouter();
  const utils = trpc.useUtils();
  const schedules = trpc.schedules.list.useQuery({ projectId });
  const [creating, setCreating] = useState(!!params.new);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<{ id: string; name: string; version: number } | null>(null);
  const onDone = () => void utils.schedules.list.invalidate();
  const pause = trpc.schedules.pause.useMutation({ onSuccess: onDone, onError: err => setNotice({ tone: 'bad', text: err.message }) });
  const resume = trpc.schedules.resume.useMutation({ onSuccess: onDone, onError: err => setNotice({ tone: 'bad', text: err.message }) });
  const cancel = trpc.schedules.cancel.useMutation({
    onSuccess: () => {
      onDone();
      setCancelling(null);
      setNotice({ tone: 'ok', text: 'Schedule cancelled. Runs it already started are not affected.' });
    },
    onError: err => setNotice({ tone: 'bad', text: err.message }),
  });

  useEffect(() => {
    if (params.new) setCreating(true);
  }, [params.new]);

  const closeCreate = () => {
    setCreating(false);
    if (params.new) navigate('/plans?view=schedules', { replace: true, keepScroll: true });
  };

  const list = schedules.data ?? [];
  const canEdit = can('editTestPlans');

  return (
    <section aria-labelledby="schedules-title" className="page-section">
      <div className="section-title">
        <h2 id="schedules-title">Schedules</h2>
        {canEdit && (
          <Button variant="primary" size="sm" disabled={isDemo} onClick={() => setCreating(true)}>
            New schedule
          </Button>
        )}
      </div>
      {notice && (
        <Notice tone={notice.tone} onDismiss={() => setNotice(null)} live>
          {notice.text}
        </Notice>
      )}
      {schedules.isLoading ? (
        <LoadingBlock label="Loading schedules" />
      ) : schedules.isError ? (
        <Notice tone="bad">{errorMessage(schedules.error, 'Schedules could not be loaded.')}</Notice>
      ) : !list.length ? (
        <div className="panel">
          <Empty title="Nothing scheduled">Run an approved plan every morning, or once before a release, without anyone pressing start.</Empty>
        </div>
      ) : (
        <div className="panel table-wrap">
          <table className="table table--stack">
            <thead>
              <tr>
                <th scope="col">Schedule</th>
                <th scope="col">When</th>
                <th scope="col">Next run</th>
                <th scope="col">Last run</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map(schedule => (
                <Fragment key={schedule.id}>
                  <tr>
                    <td className="cell-lead">
                      <div className="cell-main">
                        <strong>{schedule.name}</strong>
                        <span>{schedule.planName}</span>
                      </div>
                    </td>
                    <td data-label="When">
                      <div className="cell-main">
                        <span className="cell-text">{schedule.scheduleDescription}</span>
                        <span className="mono">{schedule.timezone}</span>
                      </div>
                    </td>
                    <td data-label="Next run">{schedule.nextRunAt ? <time dateTime={schedule.nextRunAt}>{fmtRelative(schedule.nextRunAt)}</time> : '—'}</td>
                    <td data-label="Last run">
                      {schedule.lastRunAt ? (
                        <span className="score-cell">
                          {fmtRelative(schedule.lastRunAt)}
                          {schedule.lastRunStatus && <RunStatus status={schedule.lastRunStatus} />}
                        </span>
                      ) : (
                        'Not yet'
                      )}
                    </td>
                    <td data-label="Status">
                      <span className={`tag${schedule.status === 'active' ? ' tag--accent' : ''}`}>{statusLabel(schedule.status)}</span>
                    </td>
                    <td className="actions">
                      <span className="row-actions">
                        <Button size="sm" variant="ghost" aria-expanded={expanded === schedule.id} onClick={() => setExpanded(expanded === schedule.id ? null : schedule.id)}>
                          History
                        </Button>
                        {canEdit && schedule.status === 'active' && (
                          <Button size="sm" disabled={pause.isPending || isDemo} onClick={() => pause.mutate({ id: schedule.id, expectedVersion: schedule.version })}>
                            Pause
                          </Button>
                        )}
                        {canEdit && schedule.status === 'paused' && (
                          <Button size="sm" disabled={resume.isPending || isDemo} onClick={() => resume.mutate({ id: schedule.id, expectedVersion: schedule.version })}>
                            Resume
                          </Button>
                        )}
                        {canEdit && (schedule.status === 'active' || schedule.status === 'paused') && (
                          <Button
                            size="sm"
                            variant="quiet-danger"
                            disabled={isDemo}
                            onClick={() => setCancelling({ id: schedule.id, name: schedule.name, version: schedule.version })}
                          >
                            Cancel
                          </Button>
                        )}
                      </span>
                    </td>
                  </tr>
                  {expanded === schedule.id && (
                    <tr className="row-detail">
                      <td colSpan={6}>
                        {schedule.lastError && <Notice tone="bad" title="Last error">{schedule.lastError}</Notice>}
                        <History scheduleId={schedule.id} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <NewScheduleDialog
        open={creating}
        initialPlanId={params.new && params.new !== '1' ? params.new : undefined}
        onClose={closeCreate}
        onCreated={name => {
          closeCreate();
          setNotice({ tone: 'ok', text: `“${name}” is scheduled.` });
        }}
      />

      <Dialog
        open={!!cancelling}
        onClose={() => setCancelling(null)}
        role="alertdialog"
        title="Cancel this schedule?"
        description={cancelling ? `“${cancelling.name}” will not start any more runs. Runs it already started carry on; stop those from Runs.` : undefined}
        actions={
          <>
            <Button variant="ghost" onClick={() => setCancelling(null)}>
              Keep schedule
            </Button>
            <Button
              variant="danger"
              disabled={cancel.isPending}
              onClick={() => cancelling && cancel.mutate({ id: cancelling.id, expectedVersion: cancelling.version })}
            >
              {cancel.isPending ? 'Cancelling…' : 'Cancel schedule'}
            </Button>
          </>
        }
      />
    </section>
  );
}
