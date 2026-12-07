const WORKSPACE_PAGES = new Set(['dashboard', 'projects', 'targets', 'plans', 'runs', 'reports', 'organization', 'settings', 'history', 'schedules']);

export function isDashboardV2(pathname: string): boolean {
  return pathname === '/dashboard-v2' || pathname.startsWith('/dashboard-v2/');
}

export function workspaceTab(pathname: string): string {
  const page = (isDashboardV2(pathname) ? pathname.slice('/dashboard-v2'.length) : pathname).replace(/^\/+|\/+$/g, '');
  return page && page !== 'dashboard' && WORKSPACE_PAGES.has(page) ? page : 'projects';
}

export function toCurrentWorkspacePath(path: string): string {
  const [pathname] = path.split(/[?#]/);
  if (!isDashboardV2(pathname)) return path;
  const relative = pathname.slice('/dashboard-v2'.length).replace(/\/$/, '');
  return `${relative || '/dashboard'}${path.slice(pathname.length)}`;
}
