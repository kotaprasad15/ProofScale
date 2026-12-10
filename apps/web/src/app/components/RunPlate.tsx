import { fmtMs, fmtPct, fmtRps } from '../../lib/format';
import { HARD_CAP_ERROR_RATE_PERCENT, LIMITS } from '../../lib/readiness';
import type { TelemetryPoint } from '../data';
import { LimitStrip } from './Charts';

/**
 * The run plate: request rate against the rate limit, p95 against the plan's
 * budget, and errors against the 5% hard cap, on one shared time axis.
 */
export function RunPlate({
  points,
  duration,
  rateLimit,
  p95Limit,
  caption,
  live,
}: {
  points: TelemetryPoint[];
  duration: number;
  rateLimit?: number | null;
  p95Limit?: number | null;
  caption?: string;
  live?: boolean;
}) {
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(fraction => Math.round(duration * fraction));
  return (
    <div className="plate">
      <div className="plate__strips">
        <LimitStrip
          title="Requests per second"
          points={points.map(point => ({ t: point.t, value: point.rps }))}
          duration={duration}
          limit={rateLimit}
          limitLabel={rateLimit ? `Rate limit ${rateLimit} req/s${rateLimit === LIMITS.MAX_REQUESTS_PER_SECOND ? ' (platform cap)' : ''}` : undefined}
          unit="req/s"
          format={fmtRps}
        />
        <LimitStrip
          title="p95 latency"
          points={points.map(point => ({ t: point.t, value: point.p95 }))}
          duration={duration}
          limit={p95Limit}
          limitLabel={p95Limit ? `Budget ${p95Limit} ms` : undefined}
          unit="ms"
          format={fmtMs}
          danger
          emptyLabel={live ? 'Calculated from every sample when the run finishes' : undefined}
        />
        <LimitStrip
          title="Errors"
          points={points.map(point => ({ t: point.t, value: point.errorPct }))}
          duration={duration}
          limit={HARD_CAP_ERROR_RATE_PERCENT}
          limitLabel={`Hard cap ${HARD_CAP_ERROR_RATE_PERCENT}%`}
          unit="%"
          format={value => fmtPct(value)}
          danger
          height={72}
        />
      </div>
      <div className="plate__axis mono" aria-hidden="true">
        {ticks.map((tick, index) => (
          <span key={index} style={{ left: `${(index / (ticks.length - 1)) * 100}%` }}>
            {tick} s
          </span>
        ))}
      </div>
      {caption && <p className="plate__caption">{live ? <span className="status status--active">Live</span> : null} {caption}</p>}
    </div>
  );
}
