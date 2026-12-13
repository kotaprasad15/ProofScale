import React, { useState } from 'react';
import type { SessionUser } from '../App';
import { getDemoRole } from '../demo/session';
import { useNotifications } from '../hooks/useNotifications';
import type { Route } from '../lib/routes';
import { Button } from '../ui/Button';
import { AppLoading, LoadingBlock, Notice } from '../ui/Feedback';
import { TextField } from '../ui/Field';
import { errorMessage } from '../lib/format';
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

  const isDemo = !!getDemoRole();
  const realProjectId = me.activeProjectId || me.projects?.[0]?.id || projectsQuery.data?.[0]?.id;
  // A real workspace without a project cannot hold targets, plans or runs, and
  // borrowing the demo project's id only produced "Not authorized" later.
  if (!realProjectId && !isDemo) {
    if (projectsQuery.isLoading) return <AppLoading />;
    return (
      <FirstProject
        organizationId={selectedOrgId || me.activeOrganizationId || ''}
        canCreate={me.permissions?.createProject !== false}
        onCreated={() => {
          void meQuery.refetch();
          void projectsQuery.refetch();
        }}
        onLogout={onLogout}
      />
    );
  }
  const projectId = realProjectId || 'proj_demo_01';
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
        isDemo,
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

function FirstProject({
  organizationId,
  canCreate,
  onCreated,
  onLogout,
}: {
  organizationId: string;
  canCreate: boolean;
  onCreated: () => void;
  onLogout: () => void;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const create = trpc.projects.create.useMutation();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError('Use at least 2 characters.');
      return;
    }
    setError('');
    try {
      await create.mutateAsync({ organizationId, name: trimmed, environment: 'staging' });
      onCreated();
    } catch (err) {
      setError(errorMessage(err, 'The project was not created. Try again.'));
    }
  };

  return (
    <main className="session-error theme-rig">
      <div className="session-error__panel">
        <h1>Create your first project</h1>
        {canCreate ? (
          <>
            <p>A project groups the APIs you test, their plans and their reports. Name it after the API or service you will test first.</p>
            <form className="form-stack" onSubmit={event => void submit(event)} noValidate>
              <TextField label="Project name" value={name} placeholder="Checkout API" error={error || undefined} onChange={event => setName(event.target.value)} />
              <div className="session-error__actions">
                <Button type="submit" variant="primary" disabled={create.isPending}>
                  {create.isPending ? 'Creating…' : 'Create project'}
                </Button>
                <Button variant="ghost" onClick={onLogout}>
                  Sign out
                </Button>
              </div>
            </form>
          </>
        ) : (
          <>
            <Notice tone="info">You are not part of a project in this workspace yet. Ask a workspace owner or admin to add you to one.</Notice>
            <div className="session-error__actions">
              <Button variant="ghost" onClick={onLogout}>
                Sign out
              </Button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
