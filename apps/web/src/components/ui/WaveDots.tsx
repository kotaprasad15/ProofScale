import { LogoLoader } from './LogoLoader';

export function WaveDots({ label = 'Loading', size = 'md', className = '' }: { label?: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return <LogoLoader label={label} size={size} className={className}/>;
}
export function AppLoading() {
  return <div className="app-loading"><LogoLoader size="lg" label="Preparing your workspace"/><span className="loading-wordmark">Ratecap.</span></div>;
}
