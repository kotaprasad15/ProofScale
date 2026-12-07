import type { CSSProperties } from 'react';

export function WaveDots({ label = 'Loading', size = 'md', className = '' }: { label?: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return <span role="status" className={`wave-status ${className}`}>
    <span className="wave-dots" aria-hidden="true">{Array.from({ length: 5 }, (_, i) => <span key={i} style={{ '--dot-delay': `${i * .1}s` } as CSSProperties} />)}</span>
    <span className={label === 'Loading' ? 'sr-only' : 'wave-label'}>{label}</span>
  </span>;
}
export function AppLoading() {
  return <div className="app-loading"><div className="eyebrow">Ratecap / readiness instrument</div><WaveDots label="Preparing your workspace" /></div>;
}
