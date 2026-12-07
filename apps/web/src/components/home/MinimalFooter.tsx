import { BrandLogo } from '../BrandLogo';
export function MinimalFooter({ onSignIn }: { onSignIn?: () => void }) {
  return <footer className="site-footer container-shell"><div><BrandLogo onClick={() => { location.href = '/'; }}/><p>Application readiness. Backed by evidence.</p></div><nav aria-label="Footer"><a href="/docs">Documentation</a><a href="/#safety">Safety</a><a href="/faq">FAQ</a>{onSignIn && <button onClick={onSignIn}>Login</button>}</nav><span className="mono">© {new Date().getFullYear()} Ratecap</span></footer>;
}
