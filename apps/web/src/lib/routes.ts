/**
 * URL routing for the whole site. Pure functions with no imports, so the
 * routing test can load this file on its own.
 */

export type AppTab = 'overview' | 'targets' | 'plans' | 'runs' | 'reports' | 'settings';

export type Route =
  | { kind: 'home' }
  | { kind: 'signin' }
  | { kind: 'signup' }
  | { kind: 'docs' }
  | { kind: 'faq' }
  | { kind: 'share'; token: string }
  | { kind: 'app'; tab: AppTab; page: 'index' | 'new'; params: Record<string, string> };

const APP_PATHS: Record<string, AppTab> = {
  '/dashboard': 'overview',
  '/targets': 'targets',
  '/plans': 'plans',
  '/runs': 'runs',
  '/reports': 'reports',
  '/settings': 'settings',
};

/** Old addresses and where they live now. Query strings and fragments are kept. */
const MOVED: Record<string, { path: string; params?: Record<string, string> }> = {
  '/projects': { path: '/dashboard' },
  '/history': { path: '/reports', params: { view: 'trends' } },
  '/schedules': { path: '/plans', params: { view: 'schedules' } },
  '/organization': { path: '/settings', params: { section: 'team' } },
};

function split(path: string) {
  const hashIndex = path.indexOf('#');
  const hash = hashIndex >= 0 ? path.slice(hashIndex) : '';
  const beforeHash = hashIndex >= 0 ? path.slice(0, hashIndex) : path;
  const queryIndex = beforeHash.indexOf('?');
  const pathname = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash;
  const search = queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : '';
  return { pathname, search, hash };
}

function join(pathname: string, params: URLSearchParams, hash: string) {
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ''}${hash}`;
}

/**
 * Returns the canonical address for a path: strips the retired /dashboard-v2
 * prefix and redirects pages that moved. External and unknown URLs pass through.
 */
export function canonicalPath(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//')) return path;
  const { pathname: rawPath, search, hash } = split(path);
  let pathname = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath;
  if (pathname === '/dashboard-v2') pathname = '/dashboard';
  else if (pathname.startsWith('/dashboard-v2/')) pathname = pathname.slice('/dashboard-v2'.length);

  const params = new URLSearchParams(search);
  const moved = MOVED[pathname];
  if (moved) {
    pathname = moved.path;
    for (const [key, value] of Object.entries(moved.params ?? {})) if (!params.has(key)) params.set(key, value);
  }
  if (pathname === '/plans' && params.has('planId')) pathname = '/plans/new';

  const rebuilt = join(pathname, params, hash);
  return rebuilt === path ? path : rebuilt;
}

export function parseRoute(pathname: string, search = ''): Route {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (path === '/' || path === '/home') return { kind: 'home' };
  if (path === '/signin') return { kind: 'signin' };
  if (path === '/signup') return { kind: 'signup' };
  if (path === '/docs') return { kind: 'docs' };
  if (path === '/faq') return { kind: 'faq' };
  if (path.startsWith('/share/')) {
    const token = decodeURIComponent(path.slice('/share/'.length));
    return { kind: 'share', token };
  }

  const params: Record<string, string> = {};
  new URLSearchParams(search).forEach((value, key) => {
    params[key] = value;
  });
  if (path === '/plans/new') return { kind: 'app', tab: 'plans', page: 'new', params };
  const tab = APP_PATHS[path] ?? 'overview';
  return { kind: 'app', tab, page: 'index', params };
}

export function pathForTab(tab: AppTab): string {
  return tab === 'overview' ? '/dashboard' : `/${tab}`;
}

export function isPublicRoute(route: Route) {
  return route.kind !== 'app';
}
