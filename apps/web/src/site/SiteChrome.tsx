import './site.css';
import { Menu, X } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import { Dialog as AriaDialog, Modal, ModalOverlay } from 'react-aria-components';
import { analyticsConfigured, openAnalyticsSettings } from '../lib/analytics';
import { Link } from '../lib/router';
import { scrollToId } from '../lib/scroll';
import { BrandLogo, ThemeToggle } from '../ui/Brand';
import { IconButton } from '../ui/Button';

const LINKS = [
  { to: '/#how-it-works', label: 'How it works' },
  { to: '/#presets', label: 'Presets' },
  { to: '/#scoring', label: 'Scoring' },
  { to: '/#safety', label: 'Safety' },
  { to: '/docs', label: 'Docs' },
  { to: '/faq', label: 'FAQ' },
];


/**
 * Section links ("/#presets") scroll within the homepage instead of
 * re-rendering it. From another page they navigate there, and the homepage
 * scrolls to the section once it has laid out.
 */
function onSectionClick(event: MouseEvent<HTMLAnchorElement>, to: string, afterClose = false) {
  if (!to.startsWith('/#') || window.location.pathname !== '/') return;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState(null, '', to);
  const id = to.slice(2);
  // The menu sheet must unmount first, or its scroll lock swallows the scroll.
  if (afterClose) window.setTimeout(() => scrollToId(id), 0);
  else scrollToId(id);
}

export function SiteHeader({ signedIn, current, showThemeToggle }: { signedIn: boolean; current?: string; showThemeToggle?: boolean }) {
  const [open, setOpen] = useState(false);
  const actions = signedIn ? (
    <Link to="/dashboard" className="btn btn--primary">
      Open dashboard
    </Link>
  ) : (
    <>
      <Link to="/signin" className="btn btn--ghost site-header__signin">
        Sign in
      </Link>
      <Link to="/signup" className="btn btn--primary">
        Start a test
      </Link>
    </>
  );

  return (
    <header className="site-header">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="site-header__inner">
        <Link to="/" className="site-header__brand" aria-label="Ratecap home">
          <BrandLogo height={26} />
        </Link>
        <nav className="site-header__nav" aria-label="Main">
          {LINKS.map(link => (
            <Link key={link.to} to={link.to} aria-current={current === link.to ? 'page' : undefined} onClick={event => onSectionClick(event, link.to)}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="site-header__actions">
          {showThemeToggle && <ThemeToggle />}
          {actions}
          <IconButton label="Open menu" className="site-header__menu" onClick={() => setOpen(true)}>
            <Menu size={20} />
          </IconButton>
        </div>
      </div>

      <ModalOverlay className="drawer-overlay site-sheet-overlay" isOpen={open} isDismissable onOpenChange={setOpen}>
        <Modal className="site-sheet">
          <AriaDialog className="site-sheet__inner" aria-label="Menu">
            <div className="site-sheet__head">
              <BrandLogo height={24} />
              <div className="site-sheet__tools">
                {showThemeToggle && <ThemeToggle />}
                <IconButton label="Close menu" onClick={() => setOpen(false)}>
                  <X size={20} />
                </IconButton>
              </div>
            </div>
            <nav aria-label="Main" className="site-sheet__nav">
              {LINKS.map(link => (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={event => {
                    setOpen(false);
                    onSectionClick(event, link.to, true);
                  }}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
            <div className="site-sheet__actions">
              {signedIn ? (
                <Link to="/dashboard" className="btn btn--primary btn--lg btn--block" onClick={() => setOpen(false)}>
                  Open dashboard
                </Link>
              ) : (
                <>
                  <Link to="/signup" className="btn btn--primary btn--lg btn--block" onClick={() => setOpen(false)}>
                    Start a test
                  </Link>
                  <Link to="/signin" className="btn btn--lg btn--block" onClick={() => setOpen(false)}>
                    Sign in
                  </Link>
                </>
              )}
            </div>
          </AriaDialog>
        </Modal>
      </ModalOverlay>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__brand">
          <BrandLogo height={24} />
          <p>Capped load tests for APIs you are authorized to test, and a report you can share.</p>
        </div>
        <nav aria-label="Footer" className="site-footer__nav">
          <Link to="/docs">Documentation</Link>
          <Link to="/faq">FAQ</Link>
          <Link to="/share/sample">Sample report</Link>
          <Link to="/#safety" onClick={event => onSectionClick(event, '/#safety')}>
            Safety limits
          </Link>
          <Link to="/signup">Create an account</Link>
          <Link to="/signin">Sign in</Link>
          <Link to="/privacy">Privacy</Link>
          {analyticsConfigured && (
            <button type="button" className="site-footer__link" onClick={openAnalyticsSettings}>
              Analytics settings
            </button>
          )}
        </nav>
        <p className="site-footer__legal">
          © {new Date().getFullYear()} Ratecap. Scores describe measured behaviour under declared conditions; they are not a guarantee of live capacity.
        </p>
      </div>
    </footer>
  );
}
