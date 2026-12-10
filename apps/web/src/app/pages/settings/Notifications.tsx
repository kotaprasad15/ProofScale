import type { NotificationEventType } from '@proofscale/shared';
import { useState } from 'react';
import { Button } from '../../../ui/Button';
import { LoadingBlock, Notice } from '../../../ui/Feedback';
import { SelectField, Switch } from '../../../ui/Field';
import { trpc } from '../../../utils/trpc';
import { useWorkspace } from '../../context';

type Category = 'run_results' | 'team_activity' | 'security_alerts';
type Channel = 'inAppEnabled' | 'pushEnabled';

const CATEGORIES: Array<{ key: Category; title: string; body: string }> = [
  { key: 'run_results', title: 'Run results', body: 'A run you can see finishes, fails or changes verdict.' },
  { key: 'team_activity', title: 'Team activity', body: 'Invitations, role changes and access requests.' },
  { key: 'security_alerts', title: 'Security alerts', body: 'Sign-ins and changes to who can do what.' },
];

function PushControl() {
  const { push, isDemo } = useWorkspace();
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  let status = 'Not supported in this browser.';
  if (push.supported) {
    status =
      push.permission === 'granted'
        ? 'On for this browser.'
        : push.permission === 'denied'
          ? 'Blocked. Allow notifications for this site in your browser settings to turn them on.'
          : 'Off for this browser.';
  }
  return (
    <section className="panel settings-card" aria-labelledby="push-title">
      <div className="panel__head">
        <h2 id="push-title">Browser notifications</h2>
      </div>
      <div className="panel__body form-stack">
        <div className="settings-row">
          <p>{status}</p>
          {push.supported && push.permission === 'default' && (
            <Button
              disabled={push.subscribing || isDemo}
              onClick={async () => {
                setMessage(null);
                const result = await push.subscribe();
                setMessage(result.success ? { tone: 'ok', text: 'Browser notifications are on.' } : { tone: 'bad', text: result.error || 'They could not be turned on.' });
              }}
            >
              {push.subscribing ? 'Asking your browser…' : 'Turn on'}
            </Button>
          )}
        </div>
        {message && (
          <Notice tone={message.tone} live>
            {message.text}
          </Notice>
        )}
      </div>
    </section>
  );
}

export function NotificationsSection() {
  const { orgId, orgRole, isDemo } = useWorkspace();
  const utils = trpc.useUtils();
  const prefsQuery = trpc.notifications.preferences.get.useQuery({ orgId: orgId || '' }, { enabled: !!orgId });
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const update = trpc.notifications.preferences.update.useMutation({
    onSuccess: () => {
      void utils.notifications.preferences.get.invalidate();
      setMessage({ tone: 'ok', text: 'Saved.' });
    },
    onError: err => setMessage({ tone: 'bad', text: err.message || 'That preference could not be saved.' }),
  });
  const mandatory = orgRole === 'owner' || orgRole === 'admin';
  const prefs = (prefsQuery.data ?? {}) as Partial<Record<Category, { inAppEnabled?: boolean; pushEnabled?: boolean; runResultFilter?: string }>>;
  const value = (category: Category, channel: Channel) => (category === 'security_alerts' && mandatory ? true : prefs[category]?.[channel] ?? true);

  const toggle = (category: Category, channel: Channel, next: boolean) => {
    if (!orgId) return;
    setMessage(null);
    update.mutate({ orgId, eventCategory: category, [channel]: next });
  };

  return (
    <div className="settings-stack">
      <PushControl />
      <section className="panel settings-card" aria-labelledby="prefs-title">
        <div className="panel__head">
          <h2 id="prefs-title">What reaches you</h2>
          <p>These apply to you only, in this workspace.</p>
        </div>
        {prefsQuery.isLoading ? (
          <LoadingBlock label="Loading preferences" />
        ) : (
          <div className="panel__body form-stack">
            <div className="table-wrap">
              <table className="table prefs">
                <thead>
                  <tr>
                    <th scope="col">Kind</th>
                    <th scope="col">In Ratecap</th>
                    <th scope="col">Browser</th>
                  </tr>
                </thead>
                <tbody>
                  {CATEGORIES.map(category => {
                    const locked = category.key === 'security_alerts' && mandatory;
                    return (
                      <tr key={category.key}>
                        <th scope="row">
                          <span className="prefs__title">{category.title}</span>
                          <span className="prefs__body">{locked ? 'Always on for owners and admins.' : category.body}</span>
                        </th>
                        <td>
                          <Switch
                            label={<span className="sr-only">{category.title} in Ratecap</span>}
                            checked={value(category.key, 'inAppEnabled')}
                            disabled={locked || update.isPending || isDemo}
                            onChange={event => toggle(category.key, 'inAppEnabled', event.target.checked)}
                          />
                        </td>
                        <td>
                          <Switch
                            label={<span className="sr-only">{category.title} in the browser</span>}
                            checked={value(category.key, 'pushEnabled')}
                            disabled={locked || update.isPending || isDemo}
                            onChange={event => toggle(category.key, 'pushEnabled', event.target.checked)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <SelectField
              label="Which run results"
              value={prefs.run_results?.runResultFilter ?? 'all'}
              disabled={update.isPending || isDemo}
              onChange={event => {
                if (!orgId) return;
                setMessage(null);
                update.mutate({ orgId, eventCategory: 'run_results', runResultFilter: event.target.value as 'all' | 'tier_change_only' | 'failures_only' });
              }}
            >
              <option value="all">Every finished run</option>
              <option value="tier_change_only">Only when the verdict changes</option>
              <option value="failures_only">Only failures</option>
            </SelectField>
            {message && (
              <Notice tone={message.tone} live>
                {message.text}
              </Notice>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

const EVENTS: Array<{ type: NotificationEventType; label: string; help: string; defaultOn: boolean }> = [
  { type: 'run.failed', label: 'Run failed', help: 'A run stopped with an error.', defaultOn: true },
  { type: 'run.timed_out', label: 'Run timed out', help: 'A run went past its time window.', defaultOn: true },
  { type: 'policy.failed', label: 'Policy failed', help: 'A run broke the release policy for its plan.', defaultOn: true },
  { type: 'policy.warning', label: 'Policy warning', help: 'A run passed the policy with warnings.', defaultOn: true },
  { type: 'schedule.failed', label: 'Schedule could not start', help: 'A scheduled run did not start.', defaultOn: true },
  { type: 'schedule.paused_due_to_error', label: 'Schedule paused itself', help: 'A schedule stopped after repeated errors.', defaultOn: true },
  { type: 'run.completed', label: 'Run completed', help: 'Every finished run. Busy projects may find this noisy.', defaultOn: false },
  { type: 'run.cancelled', label: 'Run stopped', help: 'Someone stopped a run before it finished.', defaultOn: false },
];

export function AlertsSection() {
  const { orgId, isDemo } = useWorkspace();
  const utils = trpc.useUtils();
  const rules = trpc.notificationRules.list.useQuery({ organizationId: orgId || '' }, { enabled: !!orgId });
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const upsert = trpc.notificationRules.createOrUpdate.useMutation({
    onSuccess: () => {
      void utils.notificationRules.list.invalidate();
      setMessage({ tone: 'ok', text: 'Saved.' });
    },
    onError: err => setMessage({ tone: 'bad', text: err.message || 'That alert could not be saved.' }),
  });
  const ruleFor = (type: string) => (rules.data ?? []).find(rule => rule.eventType === type && rule.projectId === null);

  return (
    <section className="panel settings-card" aria-labelledby="alerts-title">
      <div className="panel__head">
        <h2 id="alerts-title">Workspace alerts</h2>
        <p>Which events notify the whole team. Each person still chooses where they see them.</p>
      </div>
      {rules.isLoading ? (
        <LoadingBlock label="Loading alerts" />
      ) : (
        <div className="panel__body form-stack">
          <ul className="toggle-list">
            {EVENTS.map(event => {
              const enabled = ruleFor(event.type)?.enabled ?? event.defaultOn;
              return (
                <li key={event.type}>
                  <Switch
                    label={event.label}
                    description={event.help}
                    checked={enabled}
                    disabled={upsert.isPending || isDemo || !orgId}
                    onChange={changeEvent => {
                      if (!orgId) return;
                      setMessage(null);
                      upsert.mutate({ organizationId: orgId, eventType: event.type, enabled: changeEvent.target.checked, minimumSeverity: 'info' });
                    }}
                  />
                </li>
              );
            })}
          </ul>
          {message && (
            <Notice tone={message.tone} live>
              {message.text}
            </Notice>
          )}
        </div>
      )}
    </section>
  );
}
