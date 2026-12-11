import { useEffect, useState } from 'react';
import { SETTINGS_EVENT, analyticsConfigured, getConsent, privacySignal, setConsent, type Consent } from '../lib/analytics';
import { Button } from './Button';

/** Asks once whether visits may be measured. Renders nothing until analytics is configured. */
export function AnalyticsConsent() {
  const [open, setOpen] = useState(() => analyticsConfigured && !privacySignal() && getConsent() === null);

  useEffect(() => {
    if (!analyticsConfigured) return;
    const reopen = () => setOpen(true);
    window.addEventListener(SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(SETTINGS_EVENT, reopen);
  }, []);

  if (!open) return null;
  const blocked = privacySignal();
  const choose = (consent: Consent) => {
    setConsent(consent);
    setOpen(false);
  };

  return (
    <section className="consent" aria-labelledby="consent-title">
      <div className="consent__text">
        <h2 id="consent-title">Can we count your visit?</h2>
        {blocked ? (
          <p>Your browser asks sites not to track you, so Ratecap does not load Google Analytics for you.</p>
        ) : (
          <p>Ratecap uses Google Analytics to see which pages people use. It sets cookies only if you allow it, and nothing is used for ads.</p>
        )}
      </div>
      <div className="consent__actions">
        {blocked ? (
          <Button onClick={() => setOpen(false)}>Close</Button>
        ) : (
          <>
            <Button onClick={() => choose('denied')}>No thanks</Button>
            <Button variant="primary" onClick={() => choose('granted')}>
              Allow
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
