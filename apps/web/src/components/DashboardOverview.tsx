import { getDemoRole } from '../demo/session';
import { ArrowUpRight,Plus,RefreshCw,ShieldCheck,Target } from 'lucide-react';
import { useMemo } from 'react';
import { trpc } from '../utils/trpc';
import { CategoryBreakdown } from './dashboard/CategoryBreakdown';
import { RunsTable } from './dashboard/RunsTable';
import { ScoreGauge } from './dashboard/ScoreGauge';
import { LiveRunMonitorView } from './LiveRunMonitorView';
import { Button3D } from './ui/Button3D';
import { StatusChip,readinessTone } from './ui/StatusChip';
import { WaveDots } from './ui/WaveDots';

export function DashboardOverview({ projectId, onNavigate, isTester }: { projectId:string; onNavigate:(tab:string)=>void; isTester:boolean }) {
  const healthQuery = trpc.system.health.useQuery();
  const projectsQuery = trpc.projects.list.useQuery();
  const targetsQuery = trpc.targets.listByProject.useQuery({ projectId });
  const runsQuery = trpc.runs.listByProject.useQuery({ projectId });
  const completedRuns = useMemo(()=>runsQuery.data?.filter(r=>r.status==='completed') || [],[runsQuery.data]);
  const latestRun = completedRuns[0];
  const score = latestRun?.score ?? null;
  const targets = targetsQuery.data ?? [];
  const latestRunByTarget = useMemo(()=>{ const map=new Map<string,typeof completedRuns[number]>(); for (const run of completedRuns) if(!map.has(run.targetId)) map.set(run.targetId,run); return map; },[completedRuns]);
  const scores = useMemo(()=>Object.fromEntries((runsQuery.data ?? []).map(run=>[run.id,run.score])),[runsQuery.data]);
  if (runsQuery.isLoading || targetsQuery.isLoading) return <div className="mission-loading"><WaveDots label="Loading mission control"/><div className="mission-top-grid"><div className="panel skeleton h-72"/><div className="panel skeleton h-72"/></div><div className="panel skeleton h-64"/></div>;
  return <div className="mission-control">
    <div className="mission-heading"><div><span className="eyebrow">{projectsQuery.data?.find(p=>p.id===projectId)?.name ?? 'Workspace'} / Overview</span><h1>Mission control<span>.</span></h1><p>From controlled pressure to release confidence.</p></div><div className="mission-actions"><button className="icon-button" aria-label="Refresh overview" onClick={()=>{void runsQuery.refetch();void targetsQuery.refetch();void healthQuery.refetch();}}><RefreshCw size={15}/></button><Button3D onClick={()=>onNavigate(isTester?'runs':'plans')}>{isTester?'View test runs':'New readiness check'}<Plus size={15}/></Button3D></div></div>
    {(runsQuery.isError || targetsQuery.isError) && <div className="panel fetch-error" role="alert"><strong>Some workspace data could not be loaded.</strong><p>{runsQuery.error?.message || targetsQuery.error?.message}</p><Button3D variant="ghost" onClick={()=>{void runsQuery.refetch();void targetsQuery.refetch();}}>Retry</Button3D></div>}
    <div className="mission-top-grid">
      <section className="panel readiness-hero"><div className="panel-title"><h2>Latest readiness</h2><span className="neutral-chip">{getDemoRole() ? 'SAMPLE DATA' : healthQuery.data?.status === 'ok' ? 'API CONNECTED' : healthQuery.isLoading ? 'CONNECTING' : 'API UNAVAILABLE'}</span></div><div className="readiness-content"><ScoreGauge score={score}/><div><span className="mono tiny-label">{latestRun ? 'LATEST COMPLETED RUN' : 'AWAITING FIRST CHECK'}</span><h3>{score != null ? <StatusChip {...readinessTone(score)}/> : 'A clear answer starts here.'}</h3><p>{latestRun ? latestRun.targetBaseUrl : 'Register an authorized target, define a bounded plan, and measure your readiness.'}</p>{latestRun ? <button className="text-action" onClick={()=>onNavigate(`reports?runId=${latestRun.id}`)}>View readiness report <ArrowUpRight size={13}/></button> : <Button3D variant="ghost" onClick={()=>onNavigate(isTester?'runs':targets.length?'plans':'targets')}>{isTester?'View approved runs':targets.length?'Create a test plan':'Register a target'}<ArrowUpRight size={13}/></Button3D>}</div></div><div className="readiness-meta"><span><span className="mono">{targets.length}</span> targets</span><span><span className="mono">{completedRuns.length}</span> completed runs</span><span className="mono">{healthQuery.data?.scoringVersion ?? 'mvp-1'}</span></div></section>
      <CategoryBreakdown categories={latestRun?.scoreBreakdown?.categories}/>
    </div>
    <LiveRunMonitorView projectId={projectId} compact scores={scores} onSelectRun={id=>onNavigate(`reports?runId=${id}`)} onNavigateToBuilder={()=>onNavigate('plans')} onOpenMonitor={()=>onNavigate('runs')}/>
    <section className="panel targets-panel"><div className="panel-title"><h2><Target size={15}/> Authorized targets <span className="neutral-chip">{targets.length}</span></h2><button className="text-action" onClick={()=>onNavigate('targets')}>Manage targets <ArrowUpRight size={13}/></button></div>
      {targets.length ? <div className="target-list">{targets.map(target=>{ const last=latestRunByTarget.get(target.id); const history=completedRuns.filter(r=>r.targetId===target.id&&r.score!=null).slice(0,8).reverse().map(r=>r.score!); return <div className="target-list-row" key={target.id}><div className="target-icon"><Target size={18}/></div><div className="target-ident"><strong>{target.baseUrl}</strong><span><span className="neutral-chip">{target.environment}</span><ShieldCheck size={12}/>{target.authorizationStatus}</span></div><div className="target-spark"><svg viewBox="0 0 96 32" role="img" aria-label={history.length ? `Recent readiness scores: ${history.join(', ')}` : 'No scored runs yet'}>{history.length>1 && <path d={history.map((value,i)=>`${i?'L':'M'}${4+i/(history.length-1)*88},${28-value/100*24}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth="1.5"/>}{history.length===1 && <circle cx="48" cy={28-history[0]/100*24} r="2" fill="var(--accent)"/>}</svg><span className="mono">{last?.score ?? '—'}</span></div><div className="target-last"><span>Last run</span><time dateTime={last?new Date(last.createdAt).toISOString():undefined}>{last?new Date(last.createdAt).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):'Not run yet'}</time></div><button className="icon-button" aria-label={`Open ${target.baseUrl}`} onClick={()=>onNavigate(last?`reports?runId=${last.id}`:'plans')}><ArrowUpRight size={15}/></button></div>; })}</div> : <div className="panel-empty"><Target size={24}/><h3>Give your next check a destination.</h3><p>Add an endpoint you are explicitly authorized to test.</p><Button3D onClick={()=>onNavigate('targets')}>Register a target <Plus size={14}/></Button3D></div>}
    </section>
    <RunsTable runs={runsQuery.data ?? []} onSelect={id=>onNavigate(`reports?runId=${id}`)} onCreate={()=>onNavigate('plans')}/>
  </div>;
}
