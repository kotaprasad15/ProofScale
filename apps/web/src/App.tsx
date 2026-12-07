import { QueryClient,QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import React,{ useCallback,useEffect,useState } from "react";
import { HomeView } from "./components/HomeView";
import { KillSwitchView } from "./components/KillSwitchView";
import { Button3D } from './components/ui/Button3D';
import { WaveDots } from "./components/ui/WaveDots";
import { demoUser,getDemoRole,isPublicAuthOperation,setDemoRole,workspaceFetch,type DemoRole } from './demo/session';
import { useNotifications } from "./hooks/useNotifications";
import { clearSessionCredentials,hasSessionCredentials,mutationHeaders,savedUser,sessionHeaders } from './utils/session';
import { trpc } from "./utils/trpc";
import { toCurrentWorkspacePath, workspaceTab } from './utils/dashboardVersion';
const DashboardV2Layout = React.lazy(() => import('./components/dashboard-v2/DashboardV2Layout').then(m => ({ default: m.DashboardV2Layout })));
const DashboardV2Overview = React.lazy(() => import('./components/dashboard-v2/DashboardV2Overview').then(m => ({ default: m.DashboardV2Overview })));
const DashboardV2Workspace = React.lazy(() => import('./components/dashboard-v2/DashboardV2Workspace').then(m => ({ default: m.DashboardV2Workspace })));
const LoginView = React.lazy(() => import("./components/LoginView").then(m => ({ default: m.LoginView })));
const OnboardingView = React.lazy(() => import("./components/OnboardingView").then(m => ({ default: m.OnboardingView })));
const OrganizationSettingsView = React.lazy(() => import("./components/OrganizationSettingsView").then(m => ({ default: m.OrganizationSettingsView })));
const TargetRegistrationView = React.lazy(() => import("./components/TargetRegistrationView").then(m => ({ default: m.TargetRegistrationView })));
const TestPlanBuilderView = React.lazy(() => import("./components/TestPlanBuilderView").then(m => ({ default: m.TestPlanBuilderView })));
const LiveRunMonitorView = React.lazy(() => import("./components/LiveRunMonitorView").then(m => ({ default: m.LiveRunMonitorView })));
const ReportDetailView = React.lazy(() => import("./components/ReportDetailView").then(m => ({ default: m.ReportDetailView })));
const RunComparisonView = React.lazy(() => import("./components/RunComparisonView").then(m => ({ default: m.RunComparisonView })));
const DocsView = React.lazy(() => import("./components/DocsView").then(m => ({ default: m.DocsView })));
const FaqView = React.lazy(() => import("./components/FaqView").then(m => ({ default: m.FaqView })));
const HistoryView = React.lazy(() => import("./components/HistoryView").then(m => ({ default: m.HistoryView })));
const SchedulesView = React.lazy(() => import("./components/SchedulesView").then(m => ({ default: m.SchedulesView })));

import { AlertTriangle,LogOut } from "lucide-react";
import { NotificationPreferencesView } from "./components/notifications/NotificationPreferencesView";
import { NotificationRulesView } from "./components/notifications/NotificationRulesView";
import { AppLoading } from "./components/ui/WaveDots";

interface SessionUser {
  id: string;
  email: string;
  organizationId?: string;
}

interface RouteState {
  path: string;
  tab: string;
  runId: string | null;
  planId: string | null;
}

function parseLocationToRoute(): RouteState {
  const pathname = toCurrentWorkspacePath(window.location.pathname || "/");
  const searchParams = new URLSearchParams(window.location.search);
  const runId = searchParams.get("runId");
  const planId = searchParams.get("planId");

  if (pathname === "/" || pathname === "/home") {
    return { path: "/home", tab: "projects", runId: null, planId: null };
  }
  if (pathname === "/signin") {
    return { path: "/signin", tab: "projects", runId: null, planId: null };
  }
  if (pathname === "/signup") {
    return { path: "/signup", tab: "projects", runId: null, planId: null };
  }
  if (pathname === "/docs") {
    return { path: "/docs", tab: "projects", runId: null, planId: null };
  }
  if (pathname === "/faq") {
    return { path: "/faq", tab: "projects", runId: null, planId: null };
  }

  const tab = workspaceTab(pathname);

  return {
    path: pathname,
    tab,
    runId,
    planId
  };
}

function MainApp({
  currentUser,
  route,
  onNavigate,
  onLogout,
  onGoHome
}: {
  currentUser: SessionUser;
  route: RouteState;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onGoHome: () => void;
}) {
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(currentUser.organizationId || null);

  const meQuery = trpc.auth.me.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: false
  });
  const projectsQuery = trpc.projects.list.useQuery();
  const selectWorkspaceMutation = trpc.auth.selectWorkspace.useMutation();
  const navigateWorkspace = (path: string) => onNavigate(toCurrentWorkspacePath(path));

  // Real-time notifications, presence heartbeats, and web push hook
  // MUST be called unconditionally at top level to satisfy Rules of Hooks (prevents React Error #310)
  const activeOrgId = selectedOrgId || meQuery.data?.activeOrganizationId || undefined;
  const notifications = useNotifications(currentUser.id, activeOrgId);

  const handleSelectRun = (runId: string) => {
    navigateWorkspace(`/reports?runId=${runId}`);
  };

  const handleBackFromReport = () => {
    navigateWorkspace("/reports");
  };

  const handleTabChange = (tab: string) => {
    navigateWorkspace(`/${tab}`);
  };

  const handleSelectOrg = async (orgId: string) => {
    await selectWorkspaceMutation.mutateAsync({ organizationId: orgId });
    const profile = savedUser();
    if (profile) localStorage.setItem('ps_session_user', JSON.stringify({ ...profile, organizationId: orgId }));
    setSelectedOrgId(orgId);
    meQuery.refetch();
    projectsQuery.refetch();
  };

  if (meQuery.isLoading) {
    return (
      <div className="min-h-screen bg-ink-950 text-text-primary flex flex-col items-center justify-center font-sans space-y-4">
        <WaveDots size="lg" label="Resolving user session & permissions..." />
      </div>
    );
  }

  if (meQuery.isError) {
    return (
      <div className="min-h-screen bg-ink-950 text-text-primary flex flex-col items-center justify-center p-6 font-sans">
        <div className="glass-panel max-w-md w-full p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-signal-rose-soft border border-signal-rose/30 flex items-center justify-center text-signal-rose mx-auto">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-text-primary">Unable to Resolve Session</h2>
          <p className="text-xs text-text-muted leading-relaxed">
            {meQuery.error?.message || "There was a problem communicating with the Ratecap API server."}
          </p>
          <div className="flex gap-3 pt-2">
            <Button3D variant="primary"
              onClick={() => meQuery.refetch()}
              className="btn-solid-primary flex-1 justify-center cursor-pointer"
            >
              Retry Session
            </Button3D>
            <Button3D variant="ghost"
              onClick={onLogout}
              className="btn-glass-secondary flex-1 justify-center cursor-pointer"
            >
              Sign Out
            </Button3D>
          </div>
        </div>
      </div>
    );
  }

  const authData = meQuery.data;
  const isFirstTime = authData?.user?.onboardingStatus === "required" || (authData?.organizations && authData.organizations.length === 0);

  if (isFirstTime) {
    return <OnboardingView onComplete={() => meQuery.refetch()} />;
  }

  const isTester = authData?.orgRole === "tester" || authData?.projectRole === "tester";
  const activeTab = route.tab;

  // Dynamically resolve active project ID
  const projectId = authData?.activeProjectId || authData?.projects?.[0]?.id || projectsQuery.data?.[0]?.id || "proj_demo_01";

  const WorkspaceLayout = DashboardV2Layout;
  const WorkspacePage = !route.runId ? DashboardV2Workspace : CurrentWorkspacePage;
  return (
    <WorkspaceLayout
      canControlKillSwitch={authData?.user?.role === "admin"}
      activeTab={activeTab}
      onTabChange={handleTabChange}
      organizations={authData?.organizations || []}
      activeOrgId={selectedOrgId || authData?.activeOrganizationId}
      orgRole={authData?.orgRole}
      permissions={authData?.permissions}
      userEmail={authData?.user?.email || currentUser.email}
      onSelectOrg={handleSelectOrg}
      onLogout={onLogout}
      onGoHome={onGoHome}
      toasts={notifications.toasts}
      onDismissToast={notifications.dismissToast}
      onNavigate={navigateWorkspace}
    >
      <WorkspacePage key={activeTab} section={activeTab} projectId={projectId} onNavigate={handleTabChange}>
      {activeTab === "projects" && <DashboardV2Overview projectId={projectId} onNavigate={handleTabChange} isTester={isTester}/>}
      {activeTab === "targets" && <TargetRegistrationView projectId={projectId} />}
      {activeTab === "plans" && (
        <TestPlanBuilderView
          projectId={projectId}
          initialPlanId={route.planId || undefined}
          onPlanCreated={() => navigateWorkspace("/runs")}
          onLaunchRun={() => navigateWorkspace("/runs")}
        />
      )}
      {activeTab === "runs" && (
        <LiveRunMonitorView
          projectId={projectId}
          onSelectRun={handleSelectRun}
          onNavigateToBuilder={(planId) => navigateWorkspace(planId ? `/plans?planId=${planId}` : "/plans")}
        />
      )}
      {activeTab === "organization" && <OrganizationSettingsView organizationId={selectedOrgId || authData?.activeOrganizationId || "org_default_01"} />}
      {activeTab === "reports" && (
        route.runId ? (
          <ReportDetailView runId={route.runId} onBack={handleBackFromReport} />
        ) : (
          <RunComparisonView projectId={projectId} onSelectRun={handleSelectRun} />
        )
      )}
      {activeTab === "history" && (
        <HistoryView projectId={projectId} onSelectRun={handleSelectRun} />
      )}
      {activeTab === "schedules" && (
        <SchedulesView projectId={projectId} onSelectRun={handleSelectRun} />
      )}
      {activeTab === "settings" && (
        <div className="max-w-4xl mx-auto glass-panel p-6 sm:p-8 space-y-6 pb-12">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
            <div>
              <h2 className="text-xl font-bold text-text-primary">Account & System Settings</h2>
              <p className="text-xs text-text-muted mt-0.5">Manage Control Plane settings, user profile, and active session.</p>
            </div>
            <button
              onClick={onLogout}
              className="px-4 h-9 bg-signal-rose-soft hover:bg-signal-rose/20 text-signal-rose text-xs font-semibold rounded-xl border border-signal-rose/30 transition inline-flex items-center space-x-1.5 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>

          <div className="p-5 rounded-2xl bg-ink-950/80 border border-white/[0.06] text-xs space-y-3 font-mono">
            <div className="flex justify-between py-1 border-b border-white/[0.04]">
              <span className="text-text-muted">Authenticated User:</span>
              <span className="text-signal-indigo font-bold">{authData?.user?.email}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-white/[0.04]">
              <span className="text-text-muted">Display Name:</span>
              <span className="text-text-primary font-medium">{authData?.user?.displayName || "Not set"}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-white/[0.04]">
              <span className="text-text-muted">Active Organization:</span>
              <span className="text-signal-indigo font-bold">
                {authData?.organizations?.find(o => o.id === (selectedOrgId || authData?.activeOrganizationId))?.name || "None"}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-white/[0.04]">
              <span className="text-text-muted">Organization Role:</span>
              <span className="text-text-muted font-bold uppercase">{authData?.orgRole || "Member"}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-text-muted">Scoring Engine:</span>
              <span className="text-signal-teal font-bold">mvp-1 (Deterministic)</span>
            </div>
          </div>

          {/* Notification & Push Preferences */}
          <div className="p-6 rounded-2xl bg-ink-950/80 border border-white/[0.06]">
            <NotificationPreferencesView
              orgId={selectedOrgId || authData?.activeOrganizationId}
              orgRole={authData?.orgRole}
              subscribeToWebPush={notifications.subscribeToWebPush}
              pushPermission={notifications.pushPermission}
              isPushSupported={notifications.isPushSupported}
              isSubscribingPush={notifications.isSubscribingPush}
            />
          </div>

          {/* Phase 3: Readiness Notification Rules */}
          <div className="p-6 rounded-2xl bg-ink-950/80 border border-white/[0.06]">
            <NotificationRulesView organizationId={selectedOrgId || authData?.activeOrganizationId} />
          </div>

          {authData?.user?.role === 'admin' && <KillSwitchView />}
        </div>
      )}
      </WorkspacePage>
    </WorkspaceLayout>
  );
}

function CurrentWorkspacePage({ children }: { children: React.ReactNode; section: string; projectId: string; onNavigate: (tab: string) => void }) {
  return <>{children}</>;
}

export function App() {
  useEffect(() => { window.dispatchEvent(new Event('ratecap:ready')); }, []);
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(() => {
    return demoUser() || (hasSessionCredentials() ? savedUser() : null);
  });

  const [route, setRoute] = useState<RouteState>(() => parseLocationToRoute());
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        retry: 1
      }
    }
  }));

  const [trpcClient] = useState(() =>
  trpc.createClient({
    links: [
      httpBatchLink({
        url: import.meta.env.VITE_API_URL
          ? `${import.meta.env.VITE_API_URL.replace(/\/$/, "")}/trpc`
          : "/trpc",
        headers: ({ opList }) => opList.some(operation => operation.type === 'mutation') ? mutationHeaders(opList.every(operation => isPublicAuthOperation(operation.path))) : sessionHeaders(),
        fetch: (url, options) => workspaceFetch(url, { ...options, credentials: 'include', signal: options?.signal || AbortSignal.timeout(20_000) })
      })
    ]
  })
);

  // Browser Back / Forward button support (popstate listener)
  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseLocationToRoute());
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigateTo = useCallback((newPath: string, options?: { replace?: boolean }) => {
    newPath = toCurrentWorkspacePath(newPath);
    if (options?.replace) {
      window.history.replaceState(null, "", newPath);
    } else {
      window.history.pushState(null, "", newPath);
    }
    setRoute(parseLocationToRoute());
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    const current = window.location.pathname + window.location.search + window.location.hash;
    const canonical = toCurrentWorkspacePath(current);
    if (canonical !== current) navigateTo(canonical, { replace: true });
  }, [navigateTo]);

  const handleLogin = (user: SessionUser) => {
    setDemoRole(null);
    queryClient.clear();
    localStorage.setItem("ps_session_user", JSON.stringify(user));
    setCurrentUser(user);
    queryClient.invalidateQueries();
    navigateTo("/dashboard");
  };

  const handleDemoLogin = async (role: DemoRole) => {
    await queryClient.cancelQueries();
    queryClient.clear();
    setDemoRole(role);
    setCurrentUser(demoUser(role));
    navigateTo('/dashboard');
  };

  const handleLogout = async () => {
    if (getDemoRole()) {
      await queryClient.cancelQueries();
      setDemoRole(null);
      setCurrentUser(null);
      queryClient.clear();
      navigateTo('/signin');
      return;
    }
    try { await trpcClient.auth.logout.mutate(); } catch {}
    clearSessionCredentials();
    localStorage.removeItem("ps_session_user");
    setCurrentUser(null);
    queryClient.clear();
    navigateTo("/home");
  };

  const isPublicRoute = route.path === "/home" || route.path === "/" || route.path === "/signin" || route.path === "/signup" || route.path === "/docs" || route.path === "/faq";

  if (!currentUser || isPublicRoute) {
    if (route.path === "/signin" || route.path === "/signup") {
      return (
        <>
          <trpc.Provider client={trpcClient} queryClient={queryClient}>
            <QueryClientProvider client={queryClient}>
<React.Suspense fallback={<AppLoading />}>

                <LoginView
                initialMode={route.path === "/signup" ? "signup" : "signin"}
                onBackToHome={() => navigateTo("/home")}
                onLogin={handleLogin}
                onDemoLogin={handleDemoLogin}
              />
            </React.Suspense>
</QueryClientProvider>
          </trpc.Provider>
        </>
      );
    }

    if (route.path === "/docs") {
      return (
        <>
          <trpc.Provider client={trpcClient} queryClient={queryClient}>
            <QueryClientProvider client={queryClient}>
<React.Suspense fallback={<AppLoading />}>

                <DocsView
                onSignIn={() => navigateTo("/signin")}
                onSignUp={() => navigateTo("/signup")}
                isLoggedIn={!!currentUser}
                onGoToDashboard={() => navigateTo("/dashboard")}
                onLogout={handleLogout}
                userEmail={currentUser?.email}
                onGoHome={() => navigateTo("/home")}
                onNavigate={navigateTo}
              />
            </React.Suspense>
</QueryClientProvider>
          </trpc.Provider>
        </>
      );
    }

    if (route.path === "/faq") {
      return (
        <>
          <trpc.Provider client={trpcClient} queryClient={queryClient}>
            <QueryClientProvider client={queryClient}>
<React.Suspense fallback={<AppLoading />}>

                <FaqView
                onSignIn={() => navigateTo("/signin")}
                onSignUp={() => navigateTo("/signup")}
                isLoggedIn={!!currentUser}
                onGoToDashboard={() => navigateTo("/dashboard")}
                onLogout={handleLogout}
                userEmail={currentUser?.email}
                onGoHome={() => navigateTo("/home")}
                onNavigate={navigateTo}
              />
            </React.Suspense>
</QueryClientProvider>
          </trpc.Provider>
        </>
      );
    }

    // Default to Landing Homepage
    return (
      <>
        <trpc.Provider client={trpcClient} queryClient={queryClient}>
          <QueryClientProvider client={queryClient}>
<React.Suspense fallback={<AppLoading />}>

              <HomeView
                onSignIn={() => navigateTo("/signin")}
                onSignUp={() => navigateTo("/signup")}
                isLoggedIn={!!currentUser}
                onGoToDashboard={() => navigateTo("/dashboard")}
                onLogout={handleLogout}
                userEmail={currentUser?.email}
                onGoHome={() => navigateTo("/home")}
              />
          </React.Suspense>
</QueryClientProvider>
        </trpc.Provider>
      </>
    );
  }

  return (
    <>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        <QueryClientProvider client={queryClient}>
<React.Suspense fallback={<AppLoading />}>

          <MainApp
            currentUser={currentUser}
            route={route}
            onNavigate={navigateTo}
            onLogout={handleLogout}
            onGoHome={() => navigateTo("/home")}
          />
        </React.Suspense>
</QueryClientProvider>
      </trpc.Provider>
    </>
  );
}
