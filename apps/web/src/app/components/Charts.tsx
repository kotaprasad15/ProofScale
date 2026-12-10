import './charts.css';
import type { ScoreBreakdown } from '@proofscale/shared';
import { useId } from 'react';
import { isNum } from '../../lib/format';
import { READINESS_BANDS, SCORE_CATEGORIES, verdictFor } from '../../lib/readiness';

/** Tiny score history line. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return <span className="sparkline sparkline--empty">{values.length ? 'One run' : 'No runs'}</span>;
  const max = 100;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 92 + 2},${26 - (value / max) * 22}`);
  return (
    <svg className="sparkline" viewBox="0 0 96 28" role="img" aria-label={label}>
      <path d={`M${points.join(' L')}`} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <circle cx={points[points.length - 1].split(',')[0]} cy={points[points.length - 1].split(',')[1]} r="2.5" fill="currentColor" />
    </svg>
  );
}

/**
 * The five weighted signals as one bar split 30 / 25 / 20 / 15 / 10.
 * Each segment fills to the points it earned.
 */
export function SignalBar({ categories, compact }: { categories?: ScoreBreakdown['categories'] | null; compact?: boolean }) {
  return (
    <div className={`signals${compact ? ' signals--compact' : ''}`}>
      <div className="signals__bar" role="img" aria-label={describeSignals(categories)}>
        {SCORE_CATEGORIES.map(category => {
          const earned = categories?.[category.key]?.weightedScore;
          const fill = isNum(earned) ? Math.max(0, Math.min(1, earned / category.weight)) : 0;
          return (
            <span key={category.key} className="signals__segment" style={{ flexGrow: category.weight }}>
              <span className="signals__fill" style={{ transform: `scaleX(${fill})` }} />
            </span>
          );
        })}
      </div>
      {!compact && (
        <dl className="signals__legend">
          {SCORE_CATEGORIES.map(category => {
            const item = categories?.[category.key];
            return (
              <div key={category.key} style={{ flexGrow: category.weight }}>
                <dt>{category.name}</dt>
                <dd className="mono">
                  {isNum(item?.weightedScore) ? item!.weightedScore.toFixed(1) : '—'}
                  <span> / {category.weight}</span>
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
}

function describeSignals(categories?: ScoreBreakdown['categories'] | null) {
  return SCORE_CATEGORIES.map(category => {
    const earned = categories?.[category.key]?.weightedScore;
    return `${category.name} ${isNum(earned) ? earned.toFixed(1) : 'not scored'} of ${category.weight}`;
  }).join(', ');
}

/** 0–100 ruler with the four readiness bands, optional marker for a score. */
export function BandRuler({ score }: { score?: number | null }) {
  const verdict = verdictFor(score);
  const bands = [...READINESS_BANDS].reverse();
  return (
    <div className="ruler" role="img" aria-label={isNum(score) ? `Score ${score} of 100: ${verdict.label}` : 'Readiness bands from 0 to 100'}>
      <div className="ruler__track">
        {bands.map(band => (
          <span key={band.tone} className={`ruler__band ruler__band--${band.tone}`} style={{ flexGrow: band.to - band.from + 1 }} title={`${band.from}–${band.to}: ${band.label}`} />
        ))}
        {isNum(score) && <span className="ruler__marker" style={{ left: `${Math.max(0, Math.min(100, score))}%` }} />}
      </div>
      <div className="ruler__ticks mono" aria-hidden="true">
        <span style={{ left: '0%' }}>0</span>
        <span style={{ left: '50%' }}>50</span>
        <span style={{ left: '75%' }}>75</span>
        <span style={{ left: '90%' }}>90</span>
        <span style={{ left: '100%' }}>100</span>
      </div>
    </div>
  );
}

export interface SeriesPoint {
  t: number;
  value: number | null;
}

/**
 * One strip of the run plate: a line against a declared limit.
 * Paths scale with the box; labels are HTML so text never stretches.
 */
export function LimitStrip({
  title,
  points,
  duration,
  limit,
  limitLabel,
  unit,
  format,
  danger,
  height = 96,
  emptyLabel = 'Waiting for samples',
}: {
  title: string;
  points: SeriesPoint[];
  duration: number;
  limit?: number | null;
  limitLabel?: string;
  unit: string;
  format: (value: number) => string;
  danger?: boolean;
  height?: number;
  emptyLabel?: string;
}) {
  const id = useId();
  const valid = points.filter((point): point is { t: number; value: number } => isNum(point.value));
  const peak = Math.max(isNum(limit) ? limit : 0, ...valid.map(point => point.value), 1);
  const top = peak * 1.18;
  const width = 600;
  const x = (t: number) => (Math.max(0, Math.min(duration, t)) / Math.max(1, duration)) * width;
  const y = (value: number) => height - (value / top) * height;
  const path = valid.map((point, index) => `${index ? 'L' : 'M'}${x(point.t).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ');
  const area = valid.length ? `${path} L${x(valid[valid.length - 1].t).toFixed(1)},${height} L${x(valid[0].t).toFixed(1)},${height} Z` : '';
  const last = valid[valid.length - 1];
  const breached = isNum(limit) && valid.some(point => point.value > limit);

  return (
    <figure className={`strip${breached && danger ? ' strip--breached' : ''}`} aria-labelledby={`${id}-title`}>
      <figcaption className="strip__head">
        <span id={`${id}-title`} className="strip__title">
          {title}
        </span>
        <span className="strip__value mono">{last ? format(last.value) : '—'}</span>
      </figcaption>
      <div className="strip__plot graph" style={{ height }}>
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {area && <path d={area} className="strip__area" />}
          {path && <path d={path} className="strip__line" vectorEffect="non-scaling-stroke" />}
          {isNum(limit) && <line x1="0" x2={width} y1={y(limit)} y2={y(limit)} className="strip__limit" vectorEffect="non-scaling-stroke" />}
        </svg>
        {isNum(limit) && (
          <span className="strip__limit-label mono" style={{ top: `${(y(limit) / height) * 100}%` }}>
            {limitLabel ?? `Limit ${format(limit)}`}
          </span>
        )}
        {!valid.length && <span className="strip__empty">{emptyLabel}</span>}
      </div>
      <p className="sr-only">
        {valid.length
          ? `${title}: ${valid.length} measurements, latest ${format(last!.value)}${isNum(limit) ? `, limit ${format(limit)} ${unit}` : ''}${breached ? ', limit exceeded' : ''}.`
          : `${title}: no measurements yet.`}
      </p>
    </figure>
  );
}
