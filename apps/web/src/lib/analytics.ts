/**
 * Google Analytics 4, loaded only when VITE_GA_MEASUREMENT_ID is set and the
 * visitor has said yes. Browsers sending Global Privacy Control or Do Not Track
 * are never asked and never tracked. Page views are sent by hand, once per
 * address, so client-side navigation is counted and nothing is counted twice.
 */
const MEASUREMENT_ID = (import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined)?.trim() ?? '';
const CONSENT_KEY = 'ratecap_analytics_consent';
export const SETTINGS_EVENT = 'ratecap:analytics-settings';

export type Consent = 'granted' | 'denied';

type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
  interface Navigator {
    globalPrivacyControl?: boolean;
  }
}

export const analyticsConfigured = /^G-[A-Z0-9]{4,}$/.test(MEASUREMENT_ID);

export function privacySignal() {
  return navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
}

export function getConsent(): Consent | null {
  try {
    const value = localStorage.getItem(CONSENT_KEY);
    return value === 'granted' || value === 'denied' ? value : null;
  } catch {
    return null;
  }
}

let loaded = false;
let lastSent: string | null = null;
let pending: { path: string; title: string } | null = null;

function canTrack() {
  return analyticsConfigured && !privacySignal() && getConsent() === 'granted';
}

function load() {
  if (loaded || !canTrack()) return;
  loaded = true;
  window.dataLayer = window.dataLayer || [];
  // gtag.js reads the arguments object itself, so this must stay a plain function.
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
  window.gtag('js', new Date());
  window.gtag('config', MEASUREMENT_ID, { send_page_view: false });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(MEASUREMENT_ID)}`;
  document.head.appendChild(script);
  if (pending) trackPageView(pending.path, pending.title);
}

/** Query strings and share-link tokens can carry secrets, so only the bare path is reported. */
function reportablePath(path: string) {
  const pathname = path.split(/[?#]/)[0] || '/';
  return pathname.startsWith('/share/') && pathname !== '/share/sample' ? '/share/:token' : pathname;
}

export function trackPageView(path: string, title: string) {
  const page = reportablePath(path);
  if (!loaded) {
    pending = { path, title };
    return;
  }
  if (page === lastSent || !window.gtag) return;
  lastSent = page;
  pending = null;
  window.gtag('event', 'page_view', { page_location: window.location.origin + page, page_title: title });
}

export function setConsent(consent: Consent) {
  try {
    localStorage.setItem(CONSENT_KEY, consent);
  } catch {
    /* Without storage the question is asked again next visit. */
  }
  if (consent === 'granted') {
    load();
    return;
  }
  if (loaded) {
    window.gtag?.('consent', 'update', { analytics_storage: 'denied' });
    (window as unknown as Record<string, boolean>)[`ga-disable-${MEASUREMENT_ID}`] = true;
  }
  // Remove cookies GA may already have set on this host.
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0]?.trim();
    if (name && (name === '_ga' || name.startsWith('_ga_'))) {
      document.cookie = `${name}=; Max-Age=0; path=/`;
      document.cookie = `${name}=; Max-Age=0; path=/; domain=${window.location.hostname}`;
    }
  }
}

/** Starts analytics on page load when the visitor already said yes. */
export function initAnalytics() {
  load();
}

export function openAnalyticsSettings() {
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}
