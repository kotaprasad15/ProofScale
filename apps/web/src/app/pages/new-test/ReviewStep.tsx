import type { ReactNode } from 'react';
import { fmtMs, fmtPct, fmtSeconds } from '../../../lib/format';
import { normaliseTargetUrl } from '../../../lib/pendingTarget';
import { Button } from '../../../ui/Button';
import { Notice } from '../../../ui/Feedback';
import type { Draft, Errors } from './draft';

function ReviewSection({ title, step, onEdit, children }: { title: string; step: number; onEdit: (step: number) => void; children: ReactNode }) {
  return (
    <section className="review__section">
      <div className="review__head">
        <h3>{title}</h3>
        <Button size="sm" variant="ghost" onClick={() => onEdit(step)}>
          Edit
        </Button>
      </div>
      {children}
    </section>
  );
}

export function ReviewStep({ draft, liveErrors, halted, goTo }: { draft: Draft; liveErrors: Errors; halted: boolean; goTo: (step: number) => void }) {
  return (
    <div className="review">
      {Object.keys(liveErrors).length > 0 && (
        <Notice tone="bad" title="Some details still need attention.">
          Fix the highlighted steps before saving.
        </Notice>
      )}
      <ReviewSection title="Target" step={0} onEdit={goTo}>
        <dl className="kv">
          <dt>Name</dt>
          <dd>{draft.name || '—'}</dd>
          <dt>Address</dt>
          <dd className="url">{normaliseTargetUrl(draft.targetBaseUrl) ?? (draft.targetBaseUrl || '—')}</dd>
          <dt>Environment</dt>
          <dd>
            <span className={`tag${draft.environment === 'production' ? ' tag--prod' : ''}`}>{draft.environment}</span>
          </dd>
        </dl>
      </ReviewSection>
      <ReviewSection title={`Requests (${draft.requests.length})`} step={1} onEdit={goTo}>
        <ol className="review__requests">
          {draft.requests.map(request => (
            <li key={request.id} className={request.enabled ? undefined : 'is-off'}>
              <span className="mono review__method">{request.method}</span>
              <span className="mono">{request.path}</span>
              <span className="review__name">{request.name}</span>
              {!request.enabled && <span className="tag">Off</span>}
            </li>
          ))}
        </ol>
      </ReviewSection>
      <ReviewSection title="Load and limits" step={2} onEdit={goTo}>
        <dl className="kv">
          <dt>Virtual users</dt>
          <dd className="mono">{draft.virtualUsers}</dd>
          <dt>Duration</dt>
          <dd className="mono">{fmtSeconds(Number(draft.durationSeconds))}</dd>
          <dt>Rate limit</dt>
          <dd className="mono">{draft.maxRequestsPerSecond} req/s</dd>
          <dt>Timeout</dt>
          <dd className="mono">{fmtMs(Number(draft.requestTimeoutMs))}</dd>
          <dt>p95 budget</dt>
          <dd className="mono">{fmtMs(Number(draft.p95LatencyMs))}</dd>
          {draft.p99LatencyMs.trim() && (
            <>
              <dt>p99 budget</dt>
              <dd className="mono">{fmtMs(Number(draft.p99LatencyMs))}</dd>
            </>
          )}
          <dt>Highest error rate</dt>
          <dd className="mono">{fmtPct(Number(draft.maxErrorRatePercent))}</dd>
          {draft.minRequestsPerSecond.trim() && (
            <>
              <dt>Lowest throughput</dt>
              <dd className="mono">{draft.minRequestsPerSecond} req/s</dd>
            </>
          )}
        </dl>
      </ReviewSection>
      {halted && <Notice tone="bad">Testing is halted by the kill switch. You can save, but runs cannot start.</Notice>}
    </div>
  );
}
