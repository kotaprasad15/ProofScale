import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ScoreBreakdown } from '@proofscale/shared';
import { ArrowUpRight, FileText, Plus, ShieldCheck, Target } from 'lucide-react';
import { trpc } from '../../utils/trpc';
import { WaveDots } from '../ui/WaveDots';
import { SCORE_CATEGORIES } from '../home/ScoreSection';
import { shareStatus, useTrackedShares } from '../dashboard/shareState';
import { Chip } from './boardui/components/base/badges/chip';
import { Meter } from './boardui/components/base/meter/meter';
import { SearchField } from './boardui/components/base/search-field/search-field';
import { Select, SelectItem } from './boardui/components/base/select/select';
import { Button } from './boardui/components/base/buttons/button';
import { Skeleton } from './boardui/components/base/skeleton/skeleton';
import { V2DataTable, type V2Column } from './V2DataTable';

export function useV2WorkspaceData(projectId: string) {
  const projectsQuery = trpc.projects.list.useQuery();
  const targetsQuery = trpc.targets.listByProject.useQuery({ projectId });
  const runsQuery = trpc.runs.listByProject.useQuery({ projectId });
  return { projectsQuery, targetsQuery, runsQuery };
}
export type V2Run = NonNullable<ReturnType<typeof useV2WorkspaceData>['runsQuery']['data']>[number];
export type V2Target = NonNullable<ReturnType<typeof useV2WorkspaceData>['targetsQuery']['data']>[number];

export function V2Panel({ title, eyebrow, action, children, className = '' }: { title: string; eyebrow?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`v2-panel ${className}`}><header className="v2-panel-header"><div>{eyebrow && <span className="v2-kicker">{eyebrow}</span>}<h2>{title}</h2></div>{action}</header>{children}</section>;
}

export function ReadinessChip({ score }: { score: number | null | undefined }) {
  const label = score == null ? 'Not scored' : score >= 90 ? 'Ready' : score >= 75 ? 'Conditionally ready' : score >= 50 ? 'Needs investigation' : 'Not ready';
  const color = score == null ? 'soft' : score >= 90 ? 'lime' : score >= 75 ? 'yellow' : score >= 50 ? 'orange' : 'rose';
  return <Chip color={color} variant="caption" className="v2-readiness-label"><span className="v2-small-dot"/>{label}</Chip>;
}

export function V2CategoryBreakdown({ categories }: { categories?: ScoreBreakdown['categories'] }) {
  return <V2Panel title="What makes your score" eyebrow="FIVE WEIGHTED SIGNALS" action={<span className="v2-caption">Contribution / weight</span>}><div className="v2-categories">{SCORE_CATEGORIES.map(({ key, name, weight }, index) => <div className="v2-category" key={key}><span className="v2-category-index">0{index + 1}</span><Meter label={name} value={categories?.[key]?.weightedScore ?? 0} maxValue={weight} valueLabel={`${categories?.[key]?.weightedScore?.toFixed(1) ?? '—'} / ${weight}`} className="v2-dither-meter" size="lg"/></div>)}<p className="v2-caption">{categories ? 'Fixed weights. Every point is accounted for.' : 'Contributions appear after your first scored run.'}</p></div><div className="v2-cap-note"><span className="v2-cap-line"/><p><strong>5% error-rate hard cap</strong><span>A higher error rate caps readiness at 49 / 100.</span></p><span className="v2-mono">49</span></div></V2Panel>;
}

export function V2Loading({ label = 'Loading your workspace' }: { label?: string }) {
  return <div className="v2-loading" aria-label={label} aria-busy="true"><WaveDots label={label}/><Skeleton className="h-8 w-64"/><div className="v2-stats-skeleton">{[0, 1, 2, 3].map(value => <Skeleton key={value} className="h-28 w-full"/>)}</div><div className="v2-overview-grid"><Skeleton className="h-80 w-full"/><Skeleton className="h-80 w-full"/></div><Skeleton className="h-64 w-full"/></div>;
}

export function V2TargetsTable({ targets, runs, onNavigate, onManage }: { targets: V2Target[]; runs: V2Run[]; onNavigate: (tab: string) => void; onManage?: () => void }) {
  const [query, setQuery] = useState('');
  const completed = useMemo(() => runs.filter(run => run.status === 'completed'), [runs]);
  const latest = useMemo(() => { const result = new Map<string, V2Run>(); for (const run of completed) if (!result.has(run.targetId)) result.set(run.targetId, run); return result; }, [completed]);
  const filtered = useMemo(() => targets.filter(target => `${target.baseUrl} ${target.environment} ${target.authorizationStatus}`.toLowerCase().includes(query.toLowerCase())), [targets, query]);
  const columns: V2Column<V2Target>[] = [
    { id: 'target', title: 'Target', sortValue: target => target.baseUrl, render: target => <div className="v2-cell-identity"><span className="v2-target-icon"><Target size={16}/></span><div><strong>{target.baseUrl.replace(/^https?:\/\//, '')}</strong><span>{target.baseUrl}</span></div></div> },
    { id: 'environment', title: 'Environment', sortValue: target => target.environment, render: target => <Chip color="soft" variant="caption">{target.environment}</Chip> },
    { id: 'authorization', title: 'Authorization', sortValue: target => target.authorizationStatus, render: target => <span className="v2-inline-meta"><ShieldCheck size={13}/>{target.authorizationStatus}</span> },
    { id: 'score', title: 'Latest score', sortValue: target => latest.get(target.id)?.score ?? -1, render: target => { const score = latest.get(target.id)?.score; return <div className="v2-score-cell"><strong>{score ?? '—'}</strong><ReadinessChip score={score}/></div>; } },
    { id: 'trend', title: 'Score trend', render: target => { const values = completed.filter(run => run.targetId === target.id && run.score != null).slice(0, 8).reverse().map(run => run.score!); return <svg className="v2-sparkline" viewBox="0 0 96 28" role="img" aria-label={values.length ? `Readiness scores ${values.join(', ')}` : 'No scored runs'}>{values.length > 1 ? <path d={values.map((value, i) => `${i ? 'L' : 'M'}${4 + i / (values.length - 1) * 88},${24 - value / 100 * 20}`).join(' ')} stroke="var(--accent)" strokeWidth="1.5" fill="none"/> : values.length === 1 ? <circle cx="48" cy={24 - values[0] / 100 * 20} r="2" fill="var(--accent)"/> : <path d="M4 14H92" stroke="var(--border-strong)" strokeDasharray="3 4"/>}</svg>; } },
    { id: 'last', title: 'Last run', sortValue: target => String(latest.get(target.id)?.createdAt ?? ''), render: target => <span className="v2-caption">{latest.has(target.id) ? new Date(latest.get(target.id)!.createdAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Not run yet'}</span> },
    { id: 'action', title: 'Details', render: target => <Button variant="ghost" size="small" iconOnly aria-label={`View ${target.baseUrl}`} onClick={() => onNavigate(latest.has(target.id) ? `reports?runId=${latest.get(target.id)!.id}` : 'plans')}><ArrowUpRight size={15}/></Button> },
  ];
  return <V2Panel title="Authorized targets" eyebrow="YOUR TESTING PERIMETER" action={<Button variant="secondary" size="small" onClick={onManage ?? (() => onNavigate('targets'))}>Manage targets <ArrowUpRight size={13}/></Button>}><div className="v2-table-toolbar"><SearchField aria-label="Search targets" placeholder="Search targets…" value={query} onChange={setQuery} shape="rounded"/><span className="v2-caption">{targets.length} registered {targets.length === 1 ? 'target' : 'targets'}</span></div><V2DataTable rows={filtered} columns={columns} label="Authorized targets" empty={!targets.length ? <div className="v2-empty"><Target size={25}/><strong>Your first check needs a destination.</strong><p>Register an endpoint you are authorized to test.</p><Button onClick={onManage ?? (() => onNavigate('targets'))}>Register a target <Plus size={14}/></Button></div> : undefined}/></V2Panel>;
}

export function V2RunsTable({ runs, onNavigate, title = 'Recent runs & reports', reportsOnly = false }: { runs: V2Run[]; onNavigate: (tab: string) => void; title?: string; reportsOnly?: boolean }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [share, setShare] = useState('All links');
  const [now, setNow] = useState(Date.now);
  const shares = useTrackedShares();
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []);
  const filtered = useMemo(() => runs.filter(run => (!reportsOnly || run.status === 'completed') && (status === 'all' || run.status === status) && (share === 'All links' || shareStatus(shares, run.id, now) === share) && `${run.planName} ${run.targetBaseUrl} ${run.id}`.toLowerCase().includes(query.toLowerCase())), [runs, query, status, share, shares, now, reportsOnly]);
  const columns: V2Column<V2Run>[] = [
    { id: 'run', title: 'Run / target', sortValue: run => run.planName, render: run => <div className="v2-cell-identity"><span className="v2-target-icon"><FileText size={16}/></span><div><strong>{run.planName}</strong><span>{run.targetBaseUrl}</span></div></div> },
    { id: 'created', title: 'Created', sortValue: run => new Date(run.createdAt).getTime(), render: run => <div className="v2-stacked-cell"><span>{new Date(run.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span><small>{new Date(run.createdAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</small></div> },
    { id: 'status', title: 'Run status', sortValue: run => run.status, render: run => <Chip color="soft" variant="caption">{run.status}</Chip> },
    { id: 'score', title: 'Readiness', sortValue: run => run.score ?? -1, render: run => <div className="v2-score-cell"><strong>{run.score ?? '—'}</strong><ReadinessChip score={run.score}/></div> },
    { id: 'share', title: 'Share link', render: run => <Chip color="soft" variant="caption">{shareStatus(shares, run.id, now)}</Chip> },
    { id: 'action', title: 'Report', render: run => <Button variant="secondary" size="xs" onClick={() => onNavigate(run.status === 'completed' ? `reports?runId=${run.id}` : 'runs')}>{run.status === 'completed' ? 'View report' : 'View run'}<ArrowUpRight size={13}/></Button> },
  ];
  return <V2Panel title={title} eyebrow="EVIDENCE, IN ORDER" action={<span className="v2-caption">{reportsOnly ? runs.filter(run => run.status === 'completed').length : runs.length} total</span>}><div className="v2-table-toolbar"><SearchField aria-label="Search runs and reports" placeholder="Search runs or targets…" value={query} onChange={setQuery} shape="rounded"/><div className="v2-table-filters"><Select aria-label="Filter run status" selectedKey={status} onSelectionChange={key => setStatus(String(key))} size="sm">{(reportsOnly ? ['all', 'completed'] : ['all', 'completed', 'running', 'queued', 'starting', 'cancelling', 'failed', 'cancelled', 'expired']).map(value => <SelectItem key={value} id={value}>{value === 'all' ? 'All statuses' : value[0].toUpperCase() + value.slice(1)}</SelectItem>)}</Select><Select aria-label="Filter share link status" selectedKey={share} onSelectionChange={key => setShare(String(key))} size="sm">{['All links', 'Active', 'Expiring', 'Expired', 'Revoked', 'Not tracked'].map(value => <SelectItem key={value} id={value}>{value}</SelectItem>)}</Select></div></div><V2DataTable rows={filtered} columns={columns} label={title} empty={!runs.length ? <div className="v2-empty"><FileText size={25}/><strong>Turn your next run into evidence.</strong><p>A bounded check produces a score and a report you can share.</p><Button onClick={() => onNavigate('plans')}>Create a test plan <Plus size={14}/></Button></div> : undefined}/><p className="v2-table-note">Share status tracks links created in this browser session. Open a report to create or revoke a link.</p></V2Panel>;
}
