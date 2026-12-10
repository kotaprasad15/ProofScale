import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { verdictFor } from '../lib/readiness';

/** The readiness stamp. Fill versus outline encodes the band; the label is always written out. */
export function Verdict({ score, label, size = 'md' }: { score: number | null | undefined; label?: string | null; size?: 'md' | 'lg' }) {
  const verdict = verdictFor(score);
  return (
    <span className={`stamp stamp--${verdict.tone}${size === 'lg' ? ' stamp--lg' : ''}`}>
      <span>{label || verdict.label}</span>
    </span>
  );
}

const ACTIVE = new Set(['queued', 'starting', 'running', 'cancelling']);

export function runStatusLabel(status: string) {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'starting':
      return 'Starting';
    case 'running':
      return 'Running';
    case 'cancelling':
      return 'Stopping';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    case 'failed':
      return 'Failed';
    case 'expired':
      return 'Expired';
    case 'draft':
      return 'Draft';
    default:
      return status.charAt(0).toUpperCase() + status.slice(1);
  }
}

export function isActiveStatus(status: string | null | undefined) {
  return !!status && ACTIVE.has(status);
}

export function RunStatus({ status }: { status: string }) {
  const tone = isActiveStatus(status)
    ? 'status--active'
    : status === 'completed'
      ? 'status--done'
      : status === 'failed' || status === 'expired'
        ? 'status--failed'
        : 'status--muted';
  return <span className={`status ${tone}`}>{runStatusLabel(status)}</span>;
}

export function Loader({ label = 'Loading' }: { label?: string }) {
  return (
    <span className="loader" role="status" aria-live="polite">
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="7" width="4" height="10" fill="currentColor" />
        <rect x="10" y="4" width="4" height="16" fill="currentColor" />
        <rect x="17" y="9" width="4" height="6" fill="currentColor" />
      </svg>
      <span>{label}</span>
    </span>
  );
}

export function LoadingBlock({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="loading-block">
      <Loader label={label} />
    </div>
  );
}

export function AppLoading() {
  return (
    <div className="app-loading">
      <Loader label="Opening Ratecap" />
    </div>
  );
}

type NoticeTone = 'info' | 'ok' | 'bad' | 'neutral';

export function Notice({
  tone = 'neutral',
  title,
  children,
  actions,
  onDismiss,
  live,
}: {
  tone?: NoticeTone;
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  onDismiss?: () => void;
  live?: boolean;
}) {
  const Icon = tone === 'bad' ? AlertTriangle : tone === 'ok' ? CheckCircle2 : Info;
  return (
    <div className={`notice${tone !== 'neutral' ? ` notice--${tone}` : ''}`} role={tone === 'bad' ? 'alert' : live ? 'status' : undefined}>
      <Icon size={16} aria-hidden="true" />
      <div>
        {title && <strong>{title}</strong>}
        {children}
      </div>
      {(actions || onDismiss) && (
        <div className="notice__actions">
          {actions}
          {onDismiss && (
            <button type="button" className="icon-btn" aria-label="Dismiss" onClick={onDismiss} style={{ width: 28, height: 28 }}>
              <X size={14} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ width = '100%', height = 16 }: { width?: number | string; height?: number | string }) {
  return <span className="skeleton" style={{ width, height }} aria-hidden="true" />;
}
