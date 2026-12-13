import { fmtInt, fmtMs, fmtPct, fmtSeconds, hostOf } from '../../../lib/format';
import { normaliseTargetUrl } from '../../../lib/pendingTarget';
import type { Draft } from './draft';

export function Envelope({ draft }: { draft: Draft }) {
  const url = normaliseTargetUrl(draft.targetBaseUrl);
  const enabled = draft.requests.filter(request => request.enabled).length;
  const rate = Number(draft.maxRequestsPerSecond);
  const duration = Number(draft.durationSeconds);
  const ceiling = Number.isFinite(rate) && Number.isFinite(duration) && rate > 0 && duration > 0 ? rate * duration : null;
  return (
    <aside className="panel envelope" aria-labelledby="envelope-title">
      <div className="panel__head">
        <h2 id="envelope-title">Test envelope</h2>
      </div>
      <dl className="kv envelope__kv">
        <dt>Target</dt>
        <dd className="url">{url ? hostOf(url) : 'Not set'}</dd>
        <dt>Environment</dt>
        <dd>
          <span className={`tag${draft.environment === 'production' ? ' tag--prod' : ''}`}>{draft.environment}</span>
        </dd>
        <dt>Requests</dt>
        <dd className="mono">
          {enabled} on{draft.requests.length > enabled ? `, ${draft.requests.length - enabled} off` : ''}
        </dd>
        <dt>Virtual users</dt>
        <dd className="mono">{draft.virtualUsers || '—'}</dd>
        <dt>Duration</dt>
        <dd className="mono">{Number(draft.durationSeconds) ? fmtSeconds(Number(draft.durationSeconds)) : '—'}</dd>
        <dt>Rate limit</dt>
        <dd className="mono">{draft.maxRequestsPerSecond ? `${draft.maxRequestsPerSecond} req/s` : '—'}</dd>
        <dt>Most requests possible</dt>
        <dd className="mono">{ceiling ? fmtInt(ceiling) : '—'}</dd>
        <dt>p95 budget</dt>
        <dd className="mono">{draft.p95LatencyMs ? fmtMs(Number(draft.p95LatencyMs)) : '—'}</dd>
        <dt>Error budget</dt>
        <dd className="mono">{draft.maxErrorRatePercent ? fmtPct(Number(draft.maxErrorRatePercent)) : '—'}</dd>
      </dl>
      <p className="envelope__note">The server checks every value again before a run starts.</p>
    </aside>
  );
}
