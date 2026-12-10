import { useEffect, useMemo, useState } from 'react';
import { Link } from '../lib/router';
import { TextField } from '../ui/Field';
import { FAQ_GROUPS, smokeLength, type Faq } from './faqData';
import { SiteFooter, SiteHeader } from './SiteChrome';
import './site.css';

function matches(item: Faq, query: string) {
  if (!query) return true;
  const haystack = `${item.question} ${item.answer.join(' ')}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every(word => haystack.includes(word));
}

export function FaqPage({ signedIn }: { signedIn: boolean }) {
  const [query, setQuery] = useState('');
  useEffect(() => {
    document.title = 'Questions · Ratecap';
  }, []);

  const groups = useMemo(
    () => FAQ_GROUPS.map(group => ({ ...group, items: group.items.filter(item => matches(item, query.trim())) })).filter(group => group.items.length > 0),
    [query],
  );
  const count = groups.reduce((total, group) => total + group.items.length, 0);

  return (
    <div className="site">
      <SiteHeader signedIn={signedIn} current="/faq" showThemeToggle />
      <main id="main" className="read">
        <header className="read__head">
          <h1>Questions</h1>
          <p>Straight answers about what Ratecap does, what it will not do, and how to read its reports.</p>
          <TextField
            className="faq-search"
            label="Search the questions"
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            autoComplete="off"
          />
          <p className="faq-count" aria-live="polite">
            {query.trim() ? `${count} ${count === 1 ? 'question' : 'questions'} found` : ''}
          </p>
        </header>

        <nav className="read__toc" aria-label="Topics">
          <p>Topics</p>
          {FAQ_GROUPS.map(group => (
            <a key={group.id} href={`#${group.id}`}>
              {group.title}
            </a>
          ))}
        </nav>

        <div className="read__body">
          {groups.length === 0 && (
            <div className="faq-empty">
              <p>Nothing matches “{query.trim()}”.</p>
              <p>
                Try a shorter word, or read the <Link to="/docs">documentation</Link>.
              </p>
            </div>
          )}
          {groups.map(group => (
            <section key={group.id} id={group.id} className="faq-group" aria-labelledby={`${group.id}-title`}>
              <h2 id={`${group.id}-title`}>{group.title}</h2>
              <div>
                {group.items.map(item => (
                  <details key={item.id} id={`q-${item.id}`} className="faq" open={query.trim() ? true : undefined}>
                    <summary>{item.question}</summary>
                    <div className="faq__answer">
                      {item.answer.map(paragraph => (
                        <p key={paragraph.slice(0, 32)}>{paragraph}</p>
                      ))}
                      {item.link && (
                        <p>
                          <Link to={item.link.to} className="text-link">
                            {item.link.label}
                          </Link>
                        </p>
                      )}
                    </div>
                  </details>
                ))}
              </div>
            </section>
          ))}

          <div className="cta-band">
            <div>
              <h2>Still deciding?</h2>
              <p>Open the demo workspace, or start with a {smokeLength} smoke test.</p>
            </div>
            <Link to={signedIn ? '/plans/new' : '/signup'} className="btn btn--primary btn--lg">
              {signedIn ? 'Create a test' : 'Create an account'}
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
