import type { TestPlan } from '@proofscale/shared';
import { useEffect, useState } from 'react';
import { fmtSeconds } from '../../lib/format';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Checkbox } from '../../ui/Field';

type PlanSummary = Pick<TestPlan, 'id' | 'name' | 'targetBaseUrl' | 'virtualUsers' | 'durationSeconds' | 'maxRequestsPerSecond'>;

/**
 * Production runs need an explicit, per-run confirmation. The checkbox starts
 * unticked every time the dialog opens.
 */
export function ProductionDialog({
  plan,
  onClose,
  onConfirm,
  starting,
}: {
  plan: PlanSummary | null;
  onClose: () => void;
  onConfirm: () => void;
  starting: boolean;
}) {
  const [acknowledged, setAcknowledged] = useState(false);
  useEffect(() => setAcknowledged(false), [plan?.id]);
  return (
    <Dialog
      open={!!plan}
      onClose={onClose}
      role="alertdialog"
      title="Send this load to production?"
      description="Production runs reach live infrastructure. Run them only when you are allowed to, and at a quiet time."
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={!acknowledged || starting} onClick={onConfirm}>
            {starting ? 'Starting…' : 'Start production run'}
          </Button>
        </>
      }
    >
      {plan && (
        <dl className="kv">
          <dt>Plan</dt>
          <dd>{plan.name}</dd>
          <dt>Target</dt>
          <dd className="url">{plan.targetBaseUrl}</dd>
          <dt>Load</dt>
          <dd className="mono">
            {plan.virtualUsers} users for {fmtSeconds(plan.durationSeconds)}, at most {plan.maxRequestsPerSecond} req/s
          </dd>
        </dl>
      )}
      <Checkbox
        checked={acknowledged}
        onChange={event => setAcknowledged(event.target.checked)}
        label="I am authorized to load-test this production system now"
        description="Your account is recorded as the person who started the run."
      />
    </Dialog>
  );
}
