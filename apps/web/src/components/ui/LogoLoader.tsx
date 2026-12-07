export function LogoLoader({ label = 'Loading', size = 'md', className = '' }: { label?: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return <span role="status" aria-live="polite" className={`logo-loader logo-loader--${size} ${className}`}>
    <svg className="logo-loader-mark" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect className="logo-loader-block" x="3" y="7" width="4" height="10"/>
      <rect className="logo-loader-block" x="10" y="4" width="4" height="16"/>
      <rect className="logo-loader-block" x="17" y="9" width="4" height="6"/>
    </svg>
    <span className={label === 'Loading' ? 'sr-only' : 'wave-label'}>{label}</span>
  </span>;
}
