import { Link } from '../lib/router';
import { SiteFooter, SiteHeader } from './SiteChrome';

/** Shown for any address the site does not have. The host also answers these with a 404 status. */
export function NotFoundPage({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="site">
      <SiteHeader signedIn={signedIn} showThemeToggle />
      <main id="main" className="read not-found">
        <header className="read__head">
          <h1>Page not found</h1>
          <p>There is no page at this address. It may have moved, or the link may be mistyped.</p>
        </header>
        <nav className="not-found__links" aria-label="Where to go next">
          <Link to="/" className="btn btn--primary">
            Go to the homepage
          </Link>
          <Link to="/docs" className="btn">
            Read the docs
          </Link>
          <Link to="/faq" className="btn">
            Browse questions
          </Link>
          {signedIn && (
            <Link to="/dashboard" className="btn">
              Open dashboard
            </Link>
          )}
        </nav>
      </main>
      <SiteFooter />
    </div>
  );
}
