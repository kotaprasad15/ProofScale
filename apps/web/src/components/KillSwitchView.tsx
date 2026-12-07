import { Power } from 'lucide-react';
import { useState } from 'react';
import { trpc } from '../utils/trpc';
import { Button3D,HoldToConfirmButton } from './ui/Button3D';
import { WaveDots } from './ui/WaveDots';

export function KillSwitchView({ compact = false, canControl = true }: { compact?: boolean; canControl?: boolean }) {
  const statusQuery = trpc.system.killSwitchStatus.useQuery();
  const toggleMutation = trpc.system.toggleKillSwitch.useMutation();
  const [confirm,setConfirm] = useState(false);
  const [error,setError] = useState<string|null>(null);
  const state = statusQuery.data;
  const enabled = state?.enabled ?? false;
  const handleToggle = async () => {
    setError(null);
    try {
      await toggleMutation.mutateAsync({ enabled: !enabled, reason: enabled ? undefined : 'Operator emergency shutdown' });
      await statusQuery.refetch(); setConfirm(false);
    } catch(err: unknown) { setError(err instanceof Error ? err.message : 'Failed to toggle the kill switch.'); }
  };
  return <div className={compact ? 'kill-switch-compact' : 'panel kill-switch-full'}>
    {!compact && <div><h2><Power size={18}/> Emergency kill switch</h2><p>Global control: halts active and queued test execution.</p></div>}
    <div className="kill-status"><Power size={13}/><span>{statusQuery.isLoading?'Checking safety state':statusQuery.isError?'Safety state unavailable':enabled?'Kill switch engaged · runs blocked':'Kill switch available'}</span></div>
    {toggleMutation.isPending ? <WaveDots label="Updating safety state"/> : !canControl ? <Button3D variant="danger" disabled title="Platform administrator permission required">Admin kill switch</Button3D> : enabled ? <Button3D variant="ghost" disabled={!state} onClick={()=>setConfirm(true)}>Disarm kill switch</Button3D> : <HoldToConfirmButton label="Hold to stop all runs" disabled={!state || statusQuery.isError} onConfirm={handleToggle}/>}
    {confirm && <div className="hold-confirm" role="group" aria-label="Confirm disarm"><span>Allow new test runs?</span><Button3D variant="ghost" disabled={toggleMutation.isPending} onClick={handleToggle}>Confirm disarm</Button3D><button onClick={()=>setConfirm(false)}>Cancel</button></div>}
    {(error || statusQuery.isError) && <span role="alert" className="kill-error">{error || 'Could not read kill switch state.'}<button onClick={()=>void statusQuery.refetch()}>Retry</button></span>}
  </div>;
}
