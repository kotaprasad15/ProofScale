/** A URL typed on the homepage, carried through sign-up into the New test form. */
const KEY = 'ratecap_pending_target';

export function savePendingTarget(url: string) {
  try {
    sessionStorage.setItem(KEY, url);
  } catch {
    /* Prefilling the form is a convenience only. */
  }
}

export function hasPendingTarget() {
  try {
    return !!sessionStorage.getItem(KEY);
  } catch {
    return false;
  }
}

/** Reads the carried URL without removing it, so a double render cannot lose it. */
export function peekPendingTarget(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function clearPendingTarget() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* Nothing to clear. */
  }
}

/** Accepts "api.example.com" or a full URL; returns a normalised https URL or null. */
export function normaliseTargetUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}
