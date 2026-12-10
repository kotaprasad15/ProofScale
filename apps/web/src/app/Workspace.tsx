import React, { useState } from 'react';
import type { SessionUser } from '../App';
import { getDemoRole } from '../demo/session';
import { useNotifications } from '../hooks/useNotifications';
import type { Route } from '../lib/routes';
import { Button } from '../ui/Button';
import { AppLoading, LoadingBlock } from '../ui/Feedback';
import { savedUser } from '../utils/session';
import { trpc } from '../utils/trpc';
import './app.css';
import { WorkspaceProvider } from './context';
import { Shell } from './Shell';

const Overview = React.lazy(() => import('./pages/Overview').then(m => ({ default: m.Overview })));
const Targets = React.lazy(() => import('./pages/Targets').then(m => ({ default: m.Targets })));
const Plans = React.lazy(() => import('./pages/Plans').then(m => ({ default: m.Plans })));
const NewTest = React.lazy(() => import('./pages/NewTest').then(m => ({ default: m.NewTest })));
const Runs = React.lazy(() => import('./pages/Runs').then(m => ({ default: m.Runs })));
const Reports = React.lazy(() => import('./pages/Reports').then(m => ({ default: m.Reports })));
const Report = React.lazy(() => import('./pages/Report').then(m => ({ default: m.Report })));
const Settings = React.lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const Onboarding = React.lazy(() => import('./pages/Onboarding').then(m => ({ default: m.Onboarding })));

type AppRoute = Extract<Route, { kind: 'app' }>;

export function Workspace({ user, route, onLogout }: { user: SessionUser; route: AppRoute; onLogout: () => void }) {
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(user.organizationId || null);
  const meQuery = trpc.auth.me.useQuery(undefined, { retry: 1, refetchOnWindowFocus: false });
  const projectsQuery = trpc.projects.list.useQuery();
  const selectWorkspace = trpc.auth.selectWorkspace.useMutation();
  const activeOrgId = selectedOrgId || meQuery.data?.activeOrganizationId || undefined;
  const notifications = useNotifications(user.id, activeOrgId);

  if (meQuery.isLoading) return <AppLoading />;

  if (meQuery.isError || !meQuery.data) {
    return (
      <main className="session-error theme-rig">
        <div className="session-error__panel">
          <h1>We couldn't open your workspace</h1>
          <p>{meQuery.error?.message || 'The Ratecap API did not respond. Check your connection and try again.'}</p>
          <div className="session-error__actions">
            <Button variant="primary" onClick={() => void meQuery.refetch()}>
              Try again
            </Button>
            <Button variant="ghost" onClick={onLogout}>
              Sign out
            </Button>
          </div>
        </div>
      </main>
    );
  }

  const me = meQuery.data;
  const needsOnboarding = me.user?.onboardingStatus === 'required' || (me.organizations && me.organizations.length === 0);
  if (needsOnboarding) {
    return (
      <React.Suspense fallback={<AppLoading />}>
        <Onboarding onComplete={() => void meQuery.refetch()} onLogout={onLogout} email={me.user?.email || user.email} />
      </React.Suspense>
    );
  }

  const projectId = me.activeProjectId || me.projects?.[0]?.id || projectsQuery.data?.[0]?.id || 'proj_demo_01';
  const project = projectsQuery.data?.find(item => item.id === projectId) ?? me.projects?.find(item => item.id === projectId);
  const orgId = selectedOrgId || me.activeOrganizationId || null;
  const organizations = (me.organizations ?? []).map(org => ({ id: org.id, name: org.name }));

  const switchOrg = async (id: string) => {
    if (!id || id === orgId) return;
    await selectWorkspace.mutateAsync({ organizationId: id });
    const profile = savedUser();
    if (profile) localStorage.setItem('ps_session_user', JSON.stringify({ ...profile, organizationId: id }));
    setSelectedOrgId(id);
    void meQuery.refetch();
    void projectsQuery.refetch();
  };

  let page: React.ReactNode;
  if (route.tab === 'overview') page = <Overview />;
  else if (route.tab === 'targets') page = <Targets params={route.params} />;
  else if (route.tab === 'plans') page = route.page === 'new' ? <NewTest params={route.params} /> : <Plans params={route.params} />;
  else if (route.tab === 'runs') page = <Runs params={route.params} />;
  else if (route.tab === 'reports') page = route.params.runId ? <Report runId={route.params.runId} /> : <Reports params={route.params} />;
  else page = <Settings params={route.params} />;

  return (
    <WorkspaceProvider
      value={{
        projectId,
        projectName: project?.name ?? 'Your project',
        orgId,
        orgName: organizations.find(org => org.id === orgId)?.name ?? 'Workspace',
        orgRole: me.orgRole ?? null,
        permissions: me.permissions ?? {},
        userEmail: me.user?.email || user.email,
        displayName: me.user?.displayName ?? null,
        isPlatformAdmin: me.user?.role === 'admin',
        isDemo: !!getDemoRole(),
        organizations,
        switchOrg,
        logout: onLogout,
        push: {
          permission: notifications.pushPermission,
          supported: notifications.isPushSupported,
          subscribing: notifications.isSubscribingPush,
          subscribe: notifications.subscribeToWebPush,
        },
      }}
    >
      <Shell route={route} toasts={notifications.toasts} onDismissToast={notifications.dismissToast}>
        <React.Suspense fallback={<LoadingBlock label="Loading page" />}>{page}</React.Suspense>
      </Shell>
    </WorkspaceProvider>
  );
}
