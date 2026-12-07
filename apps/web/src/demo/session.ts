export type DemoRole = 'owner' | 'tester';
const KEY = 'ratecap_demo_role';
let role: DemoRole | null | undefined;

export function getDemoRole(): DemoRole | null {
  if (role === undefined) {
    try { const value = sessionStorage.getItem(KEY); role = value === 'owner' || value === 'tester' ? value : null; }
    catch { role = null; }
  }
  return role;
}

export function setDemoRole(value: DemoRole | null) {
  role = value;
  try { if (value) sessionStorage.setItem(KEY, value); else sessionStorage.removeItem(KEY); } catch { /* Memory-only demo still works. */ }
}

export function demoUser(value = getDemoRole()) {
  return value ? { id: `demo_${value}`, email: `${value}@demo.ratecap.test`, organizationId: 'demo_org' } : null;
}

export function isPublicAuthOperation(path: string) {
  return ['auth.login', 'auth.signup', 'auth.checkEmailAvailability', 'auth.requestPasswordReset', 'auth.completePasswordReset'].includes(path);
}

/** Demo traffic terminates in the browser; normal authentication still uses the API. */
export async function workspaceFetch(input: RequestInfo | URL, options: RequestInit = {}) {
  const current = getDemoRole();
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, globalThis.location?.origin || 'http://localhost');
  const realAuthentication = url.pathname.startsWith('/trpc/') && url.pathname.slice(6).split(',').every(isPublicAuthOperation);
  if (current && !realAuthentication) {
    const { demoFetch } = await import('./transport');
    return demoFetch(input, options, current);
  }
  return fetch(input, options);
}
