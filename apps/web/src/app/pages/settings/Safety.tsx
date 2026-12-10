import { useState } from 'react';
import { errorMessage, fmtDateTime } from '../../../lib/format';
import { PLATFORM_LIMITS } from '../../../lib/readiness';
import { Button, HoldButton } from '../../../ui/Button';
import { Dialog } from '../../../ui/Dialog';
import { LoadingBlock, Notice } from '../../../ui/Feedback';
import { TextField } from '../../../ui/Field';
import { trpc } from '../../../utils/trpc';
import { useWorkspace } from '../../context';

export function SafetySection() {
  const { isPlatformAdmin, isDemo } = useWorkspace();
  const utils = trpc.useUtils();
  const status = trpc.system.killSwitchStatus.useQuery(undefined, { refetchInterval: 15_000 });
  const toggle = trpc.system.toggleKillSwitch.useMutation();
  const [reason, setReason] = useState('');
  const [resumeOpen, setResumeOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = status.data as undefined | { enabled: boolean; reason?: string; activatedBy?: string; activatedAt?: string };

  const set = async (enabled: boolean) => {
    setError(null);
    try {
      await toggle.mutateAsync(enabled ? { enabled, reason: reason.trim() || 'Halted from Settings' } : { enabled });
      await utils.system.killSwitchStatus.invalidate();
      setReason('');
      setResumeOpen(false);
    } catch (err) {
      setError(errorMessage(err, 'The kill switch did not change.'));
      setResumeOpen(false);
    }
  };

  return (
    <div className="settings-stack">
      <section className={`panel settings-card${state?.enabled ? ' settings-card--danger' : ''}`} aria-labelledby="kill-title">
        <div className="panel__head">
          <h2 id="kill-title">Kill switch</h2>
          {state && <span className={`tag${state.enabled ? ' tag--prod' : ' tag--accent'}`}>{state.enabled ? 'Testing halted' : 'Testing allowed'}</span>}
        </div>
        {status.isLoading ? (
          <LoadingBlock label="Checking the kill switch" />
        ) : (
          <div className="panel__body form-stack">
            <p>Halting blocks every new run and skips scheduled runs as they come due, in every workspace, not just this one. Runs already in progress carry on; stop those from Runs.</p>
            {state?.enabled ? (
              <>
                <dl className="kv">
                  <dt>Reason</dt>
                  <dd>{state.reason || 'None given'}</dd>
                  <dt>Halted by</dt>
                  <dd>{state.activatedBy || 'Unknown'}</dd>
                  <dt>Since</dt>
                  <dd>{fmtDateTime(state.activatedAt)}</dd>
                </dl>
                {isPlatformAdmin && (
                  <div>
                    <Button variant="primary" disabled={toggle.isPending || isDemo} onClick={() => setResumeOpen(true)}>
                      Allow testing again
                    </Button>
                  </div>
                )}
              </>
            ) : (
              isPlatformAdmin && (
                <>
                  <TextField label="Reason" optional value={reason} maxLength={250} placeholder="Target owner asked us to stop" onChange={event => setReason(event.target.value)} />
                  <div>
                    <HoldButton label="Halt all testing" confirmLabel="Halt now" disabled={toggle.isPending || isDemo} onConfirm={() => set(true)} />
                  </div>
                  <p className="field__hint">Press and hold for a moment, or press Enter and confirm.</p>
                </>
              )
            )}
            {!isPlatformAdmin && <Notice>Only platform administrators can change the kill switch.</Notice>}
            {error && <Notice tone="bad">{error}</Notice>}
          </div>
        )}
      </section>

      <section className="panel settings-card" aria-labelledby="limits-title">
        <div className="panel__head">
          <h2 id="limits-title">Limits every run obeys</h2>
          <p>Enforced by the server and again by the worker. Plans cannot raise them.</p>
        </div>
        <div className="panel__body">
          <table className="spec-table">
            <tbody>
              {PLATFORM_LIMITS.map(([label, value]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td className="mono">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Dialog
        open={resumeOpen}
        onClose={() => setResumeOpen(false)}
        role="alertdialog"
        title="Allow testing again?"
        description="Runs can start again across the platform, including scheduled ones as they come due."
        actions={
          <>
            <Button variant="ghost" onClick={() => setResumeOpen(false)}>
              Keep halted
            </Button>
            <Button variant="primary" disabled={toggle.isPending} onClick={() => void set(false)}>
              Allow testing
            </Button>
          </>
        }
      />
    </div>
  );
}
