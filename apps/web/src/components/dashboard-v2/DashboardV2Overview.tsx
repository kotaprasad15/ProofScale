import { useMemo } from 'react';
import { Activity, ArrowUpRight, Clock3, Gauge, Plus, RefreshCw, Target } from 'lucide-react';
import { trpc } from '../../utils/trpc';
import { getDemoRole } from '../../demo/session';
import { ScoreGauge } from '../dashboard/ScoreGauge';
import { LiveRunMonitorView } from '../LiveRunMonitorView';
import { StatCards, type Stat } from './boardui/components/application/dashboard/stat-cards';
import { Button } from './boardui/components/base/buttons/button';
import { Chip } from './boardui/components/base/badges/chip';
import { V2Telemetry } from './V2Telemetry';
import { ReadinessChip, useV2WorkspaceData, V2CategoryBreakdown, V2Loading, V2Panel, V2RunsTable, V2TargetsTable } from './WorkspacePanels';

export function DashboardV2Overview({ projectId, onNavigate, isTester }: { projectId: string; onNavigate: (tab: string) => void; isTester: boolean }) {
  const { projectsQuery, targetsQuery, runsQuery } = useV2WorkspaceData(projectId);
  const healthQuery = trpc.system.health.useQuery();
  const runs = runsQuery.data ?? [];
  const completed = useMemo(() => runs.filter(run => run.status === 'completed'), [runs]);
  const latest = completed[0];
  const score = latest?.score ?? null;
  const metrics = latest?.summaryMetrics as { p95Ms?: number; errorRate?: number; throughputRps?: number; totalRequests?: number } | undefined;
  const targets = targetsQuery.data ?? [];
  const scores = useMemo(() => Object.fromEntries(runs.map(run => [run.id, run.score])), [runs]);
  const scored = completed.filter(run => run.score != null);
  const previousScore = scored[1]?.score;
  const difference = score != null && previousScore != null ? score - previousScore : null;
  const projectName = projectsQuery.data?.find(project => project.id === projectId)?.name ?? 'Your workspace';
  const stats: Stat[] = [
    { icon: Clock3, label: 'p95 latency', value: metrics?.p95Ms != null ? `${metrics.p95Ms.toLocaleString()} ms` : '—', delta: 'Latest run', deltaColor: 'neutral', series: completed.slice(0, 12).reverse().map(run => run.summaryMetrics?.p95Ms).filter((value): value is number => typeof value === 'number'), format: value => `${Math.round(value)} ms` },
    { icon: Activity, label: 'Request throughput', value: metrics?.throughputRps != null ? `${metrics.throughputRps.toLocaleString()} /s` : '—', delta: 'Measured', deltaColor: 'neutral', series: completed.slice(0, 12).reverse().map(run => run.summaryMetrics?.throughputRps).filter((value): value is number => typeof value === 'number'), format: value => `${value.toFixed(1)} /s` },
    { icon: Gauge, label: 'Error rate', value: metrics?.errorRate != null ? `${(metrics.errorRate * 100).toFixed(2)}%` : '—', delta: '5% cap', deltaColor: 'neutral', series: completed.slice(0, 12).reverse().map(run => run.summaryMetrics?.errorRate).filter((value): value is number => typeof value === 'number').map(value => value * 100), format: value => `${value.toFixed(2)}%` },
    { icon: Target, label: 'Authorized targets', value: targets.length.toLocaleString(), delta: `${completed.length} completed runs`, deltaColor: 'neutral' },
  ];
  const refresh = () => { void runsQuery.refetch(); void targetsQuery.refetch(); void healthQuery.refetch(); };
  if (runsQuery.isLoading || targetsQuery.isLoading) return <V2Loading/>;
  return <div className="v2-overview">
    <div className="v2-heading"><div><span className="v2-kicker">{projectName}</span><h1>Mission control<span>.</span></h1><p>A clear view of your application’s readiness.</p></div><div className="v2-heading-actions"><Button variant="secondary" iconOnly aria-label="Refresh dashboard" onClick={refresh}><RefreshCw size={15}/></Button><Button className="v2-button-3d" onClick={() => onNavigate(isTester ? 'runs' : 'plans')}><Plus size={15}/>{isTester ? 'View test runs' : 'New readiness check'}</Button></div></div>
    {(runsQuery.isError || targetsQuery.isError) && <div className="v2-error" role="alert"><div><strong>Some workspace data couldn’t be loaded.</strong><p>{runsQuery.error?.message ?? targetsQuery.error?.message}</p></div><Button variant="secondary" onClick={refresh}>Retry</Button></div>}
    <div className="v2-overview-grid"><V2Panel title="Latest readiness" eyebrow="THE RELEASE SIGNAL" action={<Chip color="soft" variant="caption">{getDemoRole() ? 'Sample data' : healthQuery.data?.status === 'ok' ? 'API connected' : healthQuery.isLoading ? 'Connecting' : 'API unavailable'}</Chip>} className="v2-readiness-card"><div className="v2-readiness-body"><ScoreGauge score={score} size={208}/><div className="v2-readiness-copy"><ReadinessChip score={score}/><h3>{score == null ? 'Ready for a clearer answer?' : score >= 90 ? 'Evidence for your next release.' : score >= 75 ? 'Ready, with conditions.' : 'Know what needs attention.'}</h3><p>{latest ? latest.targetBaseUrl : 'Authorize a target, define your limits, and run a bounded readiness check.'}</p>{latest ? <Button variant="secondary" size="small" onClick={() => onNavigate(`reports?runId=${latest.id}`)}>Explore the report <ArrowUpRight size={13}/></Button> : <Button variant="secondary" onClick={() => onNavigate(isTester ? 'runs' : targets.length ? 'plans' : 'targets')}>{isTester ? 'View approved runs' : targets.length ? 'Create a test plan' : 'Register your first target'}<ArrowUpRight size={13}/></Button>}{difference != null && <span className="v2-score-change"><span className="v2-mono">{difference > 0 ? '+' : ''}{difference}</span> points from the previous scored run</span>}</div></div><div className="v2-readiness-footer"><div><span>Last completed</span><strong>{latest ? new Date(latest.createdAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Awaiting first run'}</strong></div><div><span>Scoring engine</span><strong>{healthQuery.data?.scoringVersion ?? 'mvp-1'}</strong></div><div><span>Evidence</span><strong>{completed.length} completed {completed.length === 1 ? 'run' : 'runs'}</strong></div></div></V2Panel><V2CategoryBreakdown categories={latest?.scoreBreakdown?.categories}/></div>
    <StatCards stats={stats} variant="sparkline" className="v2-stat-cards"/>
    <LiveRunMonitorView projectId={projectId} compact scores={scores} telemetryComponent={V2Telemetry} onSelectRun={id => onNavigate(`reports?runId=${id}`)} onNavigateToBuilder={() => onNavigate('plans')} onOpenMonitor={() => onNavigate('runs')}/>
    <V2TargetsTable targets={targets} runs={runs} onNavigate={onNavigate}/>
    <V2RunsTable runs={runs} onNavigate={onNavigate}/>
  </div>;
}
