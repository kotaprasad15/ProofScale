import { useState } from 'react';
import { Link } from '../../lib/router';
import { Button, HoldButton } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Notice, runStatusLabel } from '../../ui/Feedback';
import { trpc } from '../../utils/trpc';
import { useWorkspace } from '../context';
import { ACTIVE_STATES, useExecRuns } from '../data';

/** Shown in the top bar only while a test is running. Admins can halt all testing from here. */
export function RunIndicator() {
  const { projectId, isPlatformAdmin } = useWorkspace();
  const runs = useExecRuns(projectId);
  const active = runs.data?.find(run => ACTIVE_STATES.includes(run.status));
  const [haltOpen, setHaltOpen] = useState(false);
  const toggle = trpc.system.toggleKillSwitch.useMutation();
  const status = trpc.system.killSwitchStatus.useQuery(undefined, { enabled: isPlatformAdmin && !!active });
  const utils = trpc.useUtils();
  const [error, setError] = useState<string | null>(null);

  if (!active) return null;
  const progress = active.progress;
  const elapsed = progress?.elapsedSeconds ?? 0;
  const duration = progress?.durationSeconds ?? active.envelope?.durationSeconds ?? 0;
  const text = active.status === 'running' && duration ? `${elapsed} s of ${duration} s` : runStatusLabel(active.status);

  const halt = async () => {
    setError(null);
    try {
      await toggle.mutateAsync({ enabled: true, reason: 'Halted from the run indicator' });
      await utils.system.killSwitchStatus.invalidate();
      setHaltOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not halt testing.');
    }
  };

  return (
    <div className="run-indicator">
      <Link to={`/runs?runId=${encodeURIComponent(active.id)}`} className="run-indicator__link" title="Open the running test">
        <span className="status status--active">
          <span className="run-indicator__label">Running</span>
        </span>
        <span className="mono run-indicator__time">{text}</span>
      </Link>
      {isPlatformAdmin && !status.data?.enabled && (
        <>
          <Button variant="quiet-danger" size="sm" onClick={() => setHaltOpen(true)}>
            Halt tests
          </Button>
          <Dialog
            open={haltOpen}
            onClose={() => setHaltOpen(false)}
            role="alertdialog"
            title="Halt all testing?"
            description="This turns on the kill switch for the whole platform: no new or scheduled runs start until an admin turns it off in Settings. A run already in progress carries on; stop it from Runs."
            actions={
              <>
                <Button variant="ghost" onClick={() => setHaltOpen(false)}>
                  Keep running
                </Button>
                <HoldButton label="Hold to halt all tests" confirmLabel="Halt all tests" onConfirm={halt} disabled={toggle.isPending} />
              </>
            }
          >
            {error && <Notice tone="bad">{error}</Notice>}
          </Dialog>
        </>
      )}
    </div>
  );
}
