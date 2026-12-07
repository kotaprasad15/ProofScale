export function RatecapMark({ size = 24 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 17V7h4v10H3Zm7 3V4h4v16h-4Zm7-5V9h4v6h-4Z" fill="currentColor" /></svg>;
}
export function BrandLogo({ compact = false, showWordmark, title = 'Ratecap', onClick }: { compact?: boolean; showWordmark?: boolean; title?: string; onClick?: () => void }) {
  const wordmark = showWordmark ?? !compact;
  const outlined = wordmark && title === 'Ratecap';
  return <button type="button" className={`brand-logo${outlined ? ' brand-logo-full' : ''}`} onClick={onClick} aria-label="Ratecap home">
    <RatecapMark />
    {outlined ? <span className="brand-wordmark" aria-hidden="true">
      <img className="brand-image brand-image-dark" src="/brand/ratecap-logo-dark.svg" width="451" height="128" alt="" />
      <img className="brand-image brand-image-light" src="/brand/ratecap-logo-light.svg" width="451" height="128" alt="" />
    </span> : wordmark && <span>{title}<span className="brand-period">.</span></span>}
  </button>;
}
