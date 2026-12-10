import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../lib/theme';

/** The Ratecap mark: three bars, the middle one tallest. Brand cyan. */
export function RatecapMark({ size = 24 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 17V7h4v10H3Zm7 3V4h4v16h-4Zm7-5V9h4v6h-4Z" fill="currentColor" />
    </svg>
  );
}

/** The full logo, unchanged from the brand files: cyan mark plus wordmark. */
export function BrandLogo({ height = 28 }: { height?: number }) {
  const width = Math.round((451 / 128) * height);
  return (
    <span className="brand" style={{ height }}>
      <img className="brand__dark" src="/brand/ratecap-logo-dark.svg" width={width} height={height} alt="Ratecap" />
      <img className="brand__light" src="/brand/ratecap-logo-light.svg" width={width} height={height} alt="Ratecap" />
    </span>
  );
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={`Use ${next} theme`} title={`Use ${next} theme`}>
      {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
