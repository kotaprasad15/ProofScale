import { getDemoRole,workspaceFetch } from '../demo/session';
const CREDENTIALS_KEY = 'ps_session_credentials';

export function saveSessionCredentials(credentials: { sessionToken: string; csrfToken: string }) {
  sessionStorage.setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
}

export function hasSessionCredentials(): boolean {
  return !!sessionHeaders().Authorization;
}

export function clearSessionCredentials() {
  sessionStorage.removeItem(CREDENTIALS_KEY);
}

export function savedUser(): { id: string; email: string; organizationId?: string } | null {
  try {
    const user = JSON.parse(localStorage.getItem('ps_session_user') || 'null');
    return user && typeof user.id === 'string' && typeof user.email === 'string' ? user : null;
  } catch { return null; }
}

/** Profile IDs only select a workspace; the server authenticates the opaque session token. */
export function sessionHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  try {
    const credentials = JSON.parse(sessionStorage.getItem(CREDENTIALS_KEY) || 'null');
    if (typeof credentials?.sessionToken === 'string' && typeof credentials?.csrfToken === 'string') {
      headers.Authorization = `Bearer ${credentials.sessionToken}`;
      headers['x-csrf-token'] = credentials.csrfToken;
    }
  } catch {}
  const user = savedUser();
  if (typeof user?.organizationId === 'string') headers['x-organization-id'] = user.organizationId;
  return headers;
}

export async function mutationHeaders(realAuthentication = false): Promise<Record<string, string>> {
  if (getDemoRole() && !realAuthentication) return {};
  const headers = sessionHeaders();
  if (headers.Authorization) return headers;
  // A legacy cookie session still needs a matching CSRF token when signing in again.
  const base = import.meta.env.VITE_API_URL?.replace(/\/$/, '') || '';
  const response = await fetch(`${base}/api/csrf-token`, { credentials: 'include', signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error('Unable to initialize the sign-in session. Please retry.');
  const body = await response.json();
  if (typeof body.csrfToken === 'string') headers['x-csrf-token'] = body.csrfToken;
  return headers;
}

export async function authenticatedFetch(input: RequestInfo | URL, options: RequestInit = {}) {
  if (getDemoRole()) return workspaceFetch(input, options);
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(['GET', 'HEAD', 'OPTIONS'].includes(method) ? sessionHeaders() : await mutationHeaders());
  new Headers(options.headers).forEach((value, key) => headers.set(key, value));
  return fetch(input, { ...options, headers, credentials: 'include' });
}
