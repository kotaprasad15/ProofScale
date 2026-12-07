export function RatecapMark({ size = 24 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 17V7h4v10H3Zm7 3V4h4v16h-4Zm7-5V9h4v6h-4Z" fill="currentColor" /></svg>;
}
export function BrandLogo({ compact = false, showWordmark, title = 'Ratecap', onClick }: { compact?: boolean; showWordmark?: boolean; title?: string; onClick?: () => void }) {
  return <button type="button" className="brand-logo" onClick={onClick} aria-label="Ratecap home"><RatecapMark />{(showWordmark ?? !compact) && <span>{title}<span className="brand-period">.</span></span>}</button>;
}
