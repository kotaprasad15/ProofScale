import type { TestRun } from '@proofscale/shared';
import { Activity,ArrowUpRight } from 'lucide-react';
import { useEffect,useMemo,useState } from 'react';
import { Button3D } from '../ui/Button3D';
import { WaveDots } from '../ui/WaveDots';
import { TelemetryPlot } from './TelemetryPlot';

export function LiveTelemetryPanel({ runs, loading, error, onOpen, onPlan }: { runs: TestRun[]; loading: boolean; error: string | null; onOpen?: () => void; onPlan?: () => void }) {
  const active = runs.find(r=>['queued','starting','running','cancelling'].includes(r.status));
  const run = active ?? runs.find(r=>r.result);
  const [observed,setObserved] = useState<{id: string; values: {time:number;rps:number;errors:number}[]}>({id:'',values:[]});
  const progress = active?.progress;
  useEffect(() => {
    if (!active || !progress) return;
    const point = {time: progress.elapsedSeconds,rps: progress.currentRps,errors: progress.totalRequests ? progress.failedRequests/progress.totalRequests*100 : 0};
    setObserved(old => ({id:active.id,values:old.id !== active.id ? [point] : [...old.values.filter(p=>p.time!==point.time),point].slice(-80)}));
  },[active?.id, progress?.elapsedSeconds,progress?.currentRps,progress?.totalRequests,progress?.failedRequests]);
  const recorded = useMemo(() => {
    if (!run?.result?.samples.length) return [];
    const start = Date.parse(run.result.startedAt);
    const interval = Math.max(1,Math.ceil(run.result.durationSeconds/30));
    const buckets = new Map<number, {latencies:number[];errors:number}>();
    for (const sample of run.result.samples) {
      const time = Math.max(0,Math.floor((Date.parse(sample.timestamp)-start)/1000/interval)*interval);
      if (!Number.isFinite(time)) continue;
      const bucket=buckets.get(time) ?? {latencies:[],errors:0};
      bucket.latencies.push(sample.latencyMs); if (!sample.ok) bucket.errors++;
      buckets.set(time,bucket);
    }
    return [...buckets].sort((a,b)=>a[0]-b[0]).map(([time,bucket])=>{ bucket.latencies.sort((a,b)=>a-b); return {time,p95:bucket.latencies[Math.max(0,Math.ceil(bucket.latencies.length*.95)-1)],rps:bucket.latencies.length/Math.max(1,Math.min(interval,run.result!.durationSeconds-time)),errors:bucket.errors/bucket.latencies.length*100}; });
  },[run?.result]);
  const series = active ? (observed.id === active.id ? observed.values : []) : recorded;
  return <section className="panel live-panel"><div className="panel-title"><h2><Activity size={15}/> {active ? 'Live run' : 'Load telemetry'}</h2>{active ? <WaveDots label={active.status}/> : <span className="neutral-chip">{run ? 'RECORDED SAMPLES' : 'NO ACTIVE RUN'}</span>}{onOpen && <button className="text-action" onClick={onOpen}>Open monitor <ArrowUpRight size={13}/></button>}</div>
    {loading ? <div className="telemetry-loading"><WaveDots label="Loading run telemetry"/><div className="skeleton h-24 w-full"/></div> : error ? <div className="panel-empty"><p role="alert">{error}</p><Button3D variant="ghost" onClick={onOpen}>Open run monitor</Button3D></div> : <>
      <div className="telemetry-context"><span className="mono">{run ? run.targetBaseUrl : 'YOUR NEXT RUN STARTS HERE'}</span><span>{active ? `${progress?.elapsedSeconds ?? 0}s / ${progress?.durationSeconds ?? active.envelope?.durationSeconds ?? '—'}s` : run ? `Run ${run.id.slice(-8)}` : 'Register a target and define a test plan.'}</span></div>
      <div className="telemetry-grid"><TelemetryPlot label="p95 latency" unit="ms" points={active ? [] : recorded.map(p=>({time:p.time,value:p.p95}))} emptyLabel={active ? 'p95 available when samples finalize' : 'No latency samples yet'}/><TelemetryPlot label="Request ramp" unit="req/s" points={series.map(p=>({time:p.time,value:p.rps}))}/><TelemetryPlot label="Error rate" unit="%" threshold={5} points={series.map(p=>({time:p.time,value:p.errors}))}/></div>
      <div className="telemetry-foot"><span>{active ? 'Request rate and cumulative errors from worker snapshots.' : run ? 'Per-window metrics from persisted request samples.' : 'Measured results will appear here. No synthetic data.'}</span>{!run && onPlan && <Button3D variant="ghost" onClick={onPlan}>Create a test plan <ArrowUpRight size={13}/></Button3D>}</div>
    </>}
  </section>;
}
