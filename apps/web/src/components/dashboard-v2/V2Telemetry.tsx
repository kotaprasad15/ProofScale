import { useEffect, useMemo, useState } from 'react';
import type { TestRun, TestRunResult } from '@proofscale/shared';
import { ArrowUpRight } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { WaveDots } from '../ui/WaveDots';
import { Button } from './boardui/components/base/buttons/button';
import { Chip } from './boardui/components/base/badges/chip';
import { ProgressBar } from './boardui/components/base/progress/progress';
import { V2Panel } from './WorkspacePanels';

interface TelemetryPoint { time: number; p95?: number; rps: number; errors: number; }

export function recordedTelemetry(result: TestRunResult | null | undefined): TelemetryPoint[] {
  if (!result?.samples.length) return [];
  const start = Date.parse(result.startedAt);
  const interval = Math.max(1, Math.ceil(result.durationSeconds / 30));
  const buckets = new Map<number, { latencies: number[]; errors: number }>();
  for (const sample of result.samples) {
    const time = Math.max(0, Math.floor((Date.parse(sample.timestamp) - start) / 1000 / interval) * interval);
    if (!Number.isFinite(time) || !Number.isFinite(sample.latencyMs)) continue;
    const bucket = buckets.get(time) ?? { latencies: [], errors: 0 };
    bucket.latencies.push(sample.latencyMs);
    if (!sample.ok) bucket.errors++;
    buckets.set(time, bucket);
  }
  return [...buckets].sort(([a], [b]) => a - b).map(([time, bucket]) => {
    bucket.latencies.sort((a, b) => a - b);
    return { time, p95: bucket.latencies[Math.max(0, Math.ceil(bucket.latencies.length * .95) - 1)], rps: bucket.latencies.length / Math.max(1, Math.min(interval, result.durationSeconds - time)), errors: bucket.errors / bucket.latencies.length * 100 };
  });
}

function MetricChart({ label, unit, metric, points, threshold, empty }: { label: string; unit: string; metric: 'p95' | 'rps' | 'errors'; points: TelemetryPoint[]; threshold?: number; empty: string }) {
  const available = points.filter(point => point[metric] != null);
  const latest = available.at(-1)?.[metric];
  return <figure className="v2-metric-chart" aria-label={`${label}${latest != null ? `: ${latest.toFixed(1)} ${unit}` : ': no samples available'}`}><figcaption><span>{label}</span><strong>{latest == null ? '—' : latest.toLocaleString(undefined, { maximumFractionDigits: metric === 'errors' ? 2 : 1 })}<small>{unit}</small></strong></figcaption><div className="v2-chart-area">{available.length ? <ResponsiveContainer width="100%" height="100%" minWidth={0}><LineChart data={available} margin={{ top: 12, right: 12, left: -20, bottom: 0 }} accessibilityLayer><CartesianGrid stroke="var(--border)" vertical={false}/><XAxis dataKey="time" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 10, fontFamily: 'JetBrains Mono' }} tickFormatter={value => `${value}s`} minTickGap={28}/><YAxis tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 10, fontFamily: 'JetBrains Mono' }} width={52} domain={threshold ? [0, (max: number) => Math.max(threshold * 1.4, max * 1.2)] : [0, 'auto']}/><Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border-strong)', borderRadius: 8, color: 'var(--text)', fontSize: 11, fontFamily: 'JetBrains Mono' }} formatter={(value: number) => [`${value.toFixed(2)} ${unit}`, label]} labelFormatter={value => `${value}s elapsed`}/>{threshold != null && <ReferenceLine y={threshold} stroke="var(--bad)" strokeDasharray="4 4" label={{ value: `${threshold}% cap`, position: 'insideTopRight', fill: 'var(--bad)', fontSize: 10 }}/>}<Line dataKey={metric} name={label} type="linear" stroke="var(--accent)" strokeWidth={1.75} dot={available.length === 1 ? { r: 3 } : false} activeDot={{ r: 4, fill: 'var(--accent)', stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false}/></LineChart></ResponsiveContainer> : <div className="v2-chart-empty"><span className="v2-chart-grid"/><p>{empty}</p></div>}</div></figure>;
}

export function V2Telemetry({ runs, loading, error, onOpen, onPlan }: { runs: TestRun[]; loading: boolean; error: string | null; onOpen?: () => void; onPlan?: () => void }) {
  const active = runs.find(run => ['queued', 'starting', 'running', 'cancelling'].includes(run.status));
  const run = active ?? runs.find(run => run.result);
  const [observed, setObserved] = useState<{ id: string; values: TelemetryPoint[] }>({ id: '', values: [] });
  const progress = active?.progress;
  useEffect(() => {
    if (!active || !progress) return;
    const point = { time: progress.elapsedSeconds, rps: progress.currentRps, errors: progress.totalRequests ? progress.failedRequests / progress.totalRequests * 100 : 0 };
    setObserved(previous => ({ id: active.id, values: previous.id === active.id ? [...previous.values.filter(value => value.time !== point.time), point].slice(-80) : [point] }));
  }, [active?.id, progress?.elapsedSeconds, progress?.currentRps, progress?.totalRequests, progress?.failedRequests]);
  const recorded = useMemo(() => recordedTelemetry(run?.result), [run?.result]);
  const points = active ? observed.id === active.id ? observed.values : [] : recorded;
  return <V2Panel title={active ? 'Your check, in motion' : 'Under controlled pressure'} eyebrow={active ? 'LIVE TELEMETRY' : 'LATEST RECORDED TELEMETRY'} action={onOpen ? <Button variant="secondary" size="small" onClick={onOpen}>Open monitor <ArrowUpRight size={13}/></Button> : undefined}>
    {loading ? <div className="v2-empty"><WaveDots label="Loading run telemetry"/></div> : error ? <div className="v2-empty" role="alert"><p>{error}</p><Button variant="secondary" onClick={onOpen}>Open run monitor</Button></div> : <><div className="v2-telemetry-context"><span>{run?.targetBaseUrl ?? 'Your next run starts here'}</span>{active ? <WaveDots label={`${active.status} · ${progress?.elapsedSeconds ?? 0}s`}/> : <Chip color="soft" variant="caption">{run ? 'Recorded samples' : 'Awaiting first run'}</Chip>}</div>{active && <ProgressBar label="Run progress" value={progress?.elapsedSeconds ?? 0} maxValue={progress?.durationSeconds || active.envelope?.durationSeconds || 1} valueLabel={`${progress?.elapsedSeconds ?? 0}s / ${progress?.durationSeconds ?? active.envelope?.durationSeconds ?? '—'}s`} className="v2-run-progress"/>}<div className="v2-telemetry-grid"><MetricChart label="p95 latency" unit="ms" metric="p95" points={active ? [] : recorded} empty={active ? 'Available when samples finalize' : 'Latency samples appear after a run'}/><MetricChart label="Request rate" unit="req/s" metric="rps" points={points} empty="The request ramp will appear here"/><MetricChart label="Error rate" unit="%" metric="errors" points={points} threshold={5} empty="Errors are measured against the 5% cap"/></div><div className="v2-telemetry-note"><span>{active ? 'Worker snapshots · p95 available after sample finalization' : run ? `${run.result?.totalRequests.toLocaleString() ?? '—'} requests · ${run.result?.durationSeconds ?? '—'}s bounded envelope` : 'Run a bounded check to collect your first evidence.'}</span>{!run && onPlan && <Button variant="ghost" size="small" onClick={onPlan}>Create a plan <ArrowUpRight size={13}/></Button>}</div></>}
  </V2Panel>;
}
