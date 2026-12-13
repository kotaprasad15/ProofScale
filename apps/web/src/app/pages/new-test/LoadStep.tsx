import { fmtInt, fmtSeconds } from '../../../lib/format';
import { HARD_CAP_ERROR_RATE_PERCENT, HARD_CAP_SCORE, LIMITS, PRESETS } from '../../../lib/readiness';
import { Choice, TextField } from '../../../ui/Field';
import type { Draft } from './draft';

export function LoadStep({
  draft,
  update,
  updateLoad,
  shown,
}: {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  updateLoad: (patch: Partial<Draft>) => void;
  shown: (key: string) => string | undefined;
}) {
  const rate = Number(draft.maxRequestsPerSecond);
  const duration = Number(draft.durationSeconds);
  return (
    <div className="form-stack">
      <div className="field">
        <span className="field__label" id="preset-label">
          Start from a preset
        </span>
        <div className="choices presets" role="radiogroup" aria-labelledby="preset-label">
          {PRESETS.map(preset => (
            <Choice
              key={preset.key}
              name="preset"
              value={preset.key}
              checked={draft.preset === preset.key}
              onChange={() =>
                update({
                  preset: preset.key,
                  virtualUsers: String(preset.virtualUsers),
                  durationSeconds: String(preset.durationSeconds),
                  requestTimeoutMs: String(preset.timeoutMs),
                  p95LatencyMs: String(preset.p95Ms),
                  p99LatencyMs: String(preset.p99Ms),
                  maxErrorRatePercent: String(preset.errorBudgetPercent),
                })
              }
              title={
                <>
                  {preset.name}
                  <span className="preset__spec mono">
                    {preset.virtualUsers} users · {fmtSeconds(preset.durationSeconds)}
                  </span>
                </>
              }
              description={preset.description}
            />
          ))}
        </div>
        <p className="field__hint">{draft.preset ? 'Changing any number below switches to custom settings.' : 'Custom settings.'}</p>
      </div>

      <fieldset className="form-group">
        <legend>Load</legend>
        <p className="form-group__note">All virtual users start together and keep going for the whole duration.</p>
        <div className="form-grid">
          <TextField
            label="Virtual users"
            mono
            inputMode="numeric"
            value={draft.virtualUsers}
            hint={`1 to ${LIMITS.MAX_VIRTUAL_USERS}`}
            error={shown('virtualUsers')}
            onChange={event => updateLoad({ virtualUsers: event.target.value })}
          />
          <TextField
            label="Duration"
            mono
            inputMode="numeric"
            addon="s"
            value={draft.durationSeconds}
            hint={`5 to ${LIMITS.MAX_DURATION_SECONDS} seconds`}
            error={shown('durationSeconds')}
            onChange={event => updateLoad({ durationSeconds: event.target.value })}
          />
          <TextField
            label="Rate limit"
            mono
            inputMode="numeric"
            addon="req/s"
            value={draft.maxRequestsPerSecond}
            hint={`1 to ${LIMITS.MAX_REQUESTS_PER_SECOND}. Shared by all users; never exceeded.`}
            error={shown('maxRequestsPerSecond')}
            onChange={event => update({ maxRequestsPerSecond: event.target.value })}
          />
          <TextField
            label="Request timeout"
            mono
            inputMode="numeric"
            addon="ms"
            value={draft.requestTimeoutMs}
            hint={`${fmtInt(LIMITS.MIN_REQUEST_TIMEOUT_MS)} to ${fmtInt(LIMITS.MAX_REQUEST_TIMEOUT_MS)} ms`}
            error={shown('requestTimeoutMs')}
            onChange={event => updateLoad({ requestTimeoutMs: event.target.value })}
          />
        </div>
        {Number.isFinite(rate * duration) && rate > 0 && duration > 0 && (
          <p className="form-group__note mono">
            At most {fmtInt(rate * duration)} requests in total ({rate} req/s × {duration} s).
          </p>
        )}
      </fieldset>

      <fieldset className="form-group">
        <legend>Pass limits</legend>
        <p className="form-group__note">
          The report checks the run against these. An error rate above {HARD_CAP_ERROR_RATE_PERCENT}% caps the score at {HARD_CAP_SCORE} whatever you set.
        </p>
        <div className="form-grid">
          <TextField
            label="p95 latency budget"
            mono
            inputMode="numeric"
            addon="ms"
            value={draft.p95LatencyMs}
            hint="95% of requests should be faster than this."
            error={shown('p95LatencyMs')}
            onChange={event => updateLoad({ p95LatencyMs: event.target.value })}
          />
          <TextField
            label="p99 latency budget"
            optional
            mono
            inputMode="numeric"
            addon="ms"
            value={draft.p99LatencyMs}
            error={shown('p99LatencyMs')}
            onChange={event => updateLoad({ p99LatencyMs: event.target.value })}
          />
          <TextField
            label="Highest error rate"
            mono
            inputMode="decimal"
            addon="%"
            value={draft.maxErrorRatePercent}
            error={shown('maxErrorRatePercent')}
            onChange={event => updateLoad({ maxErrorRatePercent: event.target.value })}
          />
          <TextField
            label="Lowest throughput"
            optional
            mono
            inputMode="decimal"
            addon="req/s"
            value={draft.minRequestsPerSecond}
            error={shown('minRequestsPerSecond')}
            onChange={event => update({ minRequestsPerSecond: event.target.value })}
          />
        </div>
      </fieldset>
    </div>
  );
}
