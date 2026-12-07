import { useId } from 'react';
export interface PlotPoint { time: number; value: number }
export function TelemetryPlot({ points, label, unit, threshold, emptyLabel = 'Awaiting measurements' }: { points: PlotPoint[]; label: string; unit: string; threshold?: number; emptyLabel?: string }) {
  const id = useId();
  const width = 600, height = 110, top = 14, bottom = 18;
  const valid = points.filter(p => Number.isFinite(p.value) && Number.isFinite(p.time));
  const max = Math.max(threshold != null ? threshold * 1.6 : 1, ...valid.map(p => p.value)) * 1.12;
  const timeMin = valid[0]?.time ?? 0;
  const duration = Math.max(1,(valid.at(-1)?.time ?? 1)-timeMin);
  const x = (p: PlotPoint) => 8+(p.time-timeMin)/duration*(width-16);
  const y = (value: number) => height-bottom-(value/max)*(height-top-bottom);
  const path = valid.map((p,i)=>`${i?'L':'M'}${x(p).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  return <div className="telemetry-plot"><div className="plot-heading"><span>{label}</span><strong className="mono">{valid.length ? valid.at(-1)!.value.toFixed(unit === '%' ? 2 : 1) : '—'} <small>{unit}</small></strong></div>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={id} preserveAspectRatio="none"><title id={id}>{label}. {valid.length ? `${valid.length} measured points. Latest ${valid.at(-1)!.value.toFixed(2)} ${unit}.` : emptyLabel}{threshold != null ? ` Readiness hard-cap threshold: ${threshold}%.` : ''}</title>
      {[.25,.5,.75].map(n=><line key={n} x1="0" x2={width} y1={n*height} y2={n*height} stroke="var(--border)" strokeDasharray="2 5"/>)}
      {threshold != null && <><line x1="0" x2={width} y1={y(threshold)} y2={y(threshold)} stroke="var(--bad)" strokeDasharray="5 5"/><text x={width-3} y={y(threshold)-5} fill="var(--bad)" textAnchor="end" fontSize="9" fontFamily="monospace">5% / SCORE CAP 49</text></>}
      {valid.length > 1 && <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>}
      {valid.length === 1 && <circle cx={x(valid[0])} cy={y(valid[0].value)} r="3" fill="var(--accent)"/>}
      {!valid.length && <text x="300" y="70" textAnchor="middle" fill="var(--muted)" fontSize="11" fontFamily="monospace">{emptyLabel}</text>}
    </svg><div className="plot-ticks mono"><span>{valid.length ? `${timeMin.toFixed(0)}s` : '0s'}</span><span>{valid.length ? `${valid.at(-1)!.time.toFixed(0)}s` : '—'}</span></div>
  </div>;
}
