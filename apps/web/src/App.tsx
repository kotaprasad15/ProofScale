import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { httpBatchLink } from '@trpc/client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { demoUser, getDemoRole, isPublicAuthOperation, setDemoRole, workspaceFetch, type DemoRole } from './demo/session';
import { initAnalytics, trackPageView } from './lib/analytics';
import { applyHead } from './lib/head';
import { hasPendingTarget } from './lib/pendingTarget';
import { RouterProvider } from './lib/router';
import { canonicalPath, parseRoute, type Route } from './lib/routes';
import { metaForRoute } from './lib/seo';
import { AnalyticsConsent } from './ui/AnalyticsConsent';
import { AppLoading } from './ui/Feedback';
import { clearSessionCredentials, hasSessionCredentials, mutationHeaders, savedUser, sessionHeaders } from './utils/session';
import { trpc } from './utils/trpc';

const HomePage = React.lazy(() => import('./site/HomePage').then(m => ({ default: m.HomePage })));
const AuthPage = React.lazy(() => import('./site/AuthPage').then(m => ({ default: m.AuthPage })));
const DocsPage = React.lazy(() => import('./site/DocsPage').then(m => ({ default: m.DocsPage })));
const FaqPage = React.lazy(() => import('./site/FaqPage').then(m => ({ default: m.FaqPage })));
const PrivacyPage = React.lazy(() => import('./site/PrivacyPage').then(m => ({ default: m.PrivacyPage })));
const SharePage = React.lazy(() => import('./site/SharePage').then(m => ({ default: m.SharePage })));
const NotFoundPage = React.lazy(() => import('./site/NotFoundPage').then(m => ({ default: m.NotFoundPage })));
const Workspace = React.lazy(() => import('./app/Workspace').then(m => ({ default: m.Workspace })));

export interface SessionUser {
  id: string;
  email: string;
  organizationId?: string;
}

const NEXT_KEY = 'ratecap_next_path';

function currentLocation() {
  return { pathname: window.location.pathname || '/', search: window.location.search };
}

export function App() {
  useEffect(() => {
    window.dispatchEvent(new Event('ratecap:ready'));
    initAnalytics();
  }, []);

  const [currentUser, setCurrentUser] = useState<SessionUser | null>(() => demoUser() || (hasSessionCredentials() ? savedUser() : null));
  const [location, setLocation] = useState(currentLocation);
  const route: Route = useMemo(() => parseRoute(location.pathname, location.search), [location]);

  // Title, description, canonical and robots follow the route; analytics counts each address once.
  useEffect(() => {
    const meta = metaForRoute(route);
    applyHead(meta);
    trackPageView(location.pathname, meta.title);
  }, [route, location.pathname]);

  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } }));
  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [
        httpBatchLink({
          url: import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/trpc` : '/trpc',
          headers: ({ opList }) =>
            opList.some(operation => operation.type === 'mutation')
              ? mutationHeaders(opList.every(operation => isPublicAuthOperation(operation.path)))
              : sessionHeaders(),
          fetch: (url, options) =>
            workspaceFetch(url, { ...options, credentials: 'include', signal: options?.signal || AbortSignal.timeout(20_000) }),
        }),
      ],
    }),
  );

  const navigate = useCallback((path: string, options?: { replace?: boolean; keepScroll?: boolean }) => {
    const next = canonicalPath(path);
    if (options?.replace) window.history.replaceState(null, '', next);
    else window.history.pushState(null, '', next);
    setLocation(currentLocation());
    if (!options?.keepScroll) {
      const hash = next.includes('#') ? next.slice(next.indexOf('#') + 1) : '';
      requestAnimationFrame(() => {
        const target = hash ? document.getElementById(hash) : null;
        if (target) target.scrollIntoView();
        else window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      });
    }
  }, []);

  useEffect(() => {
    const onPop = () => setLocation(currentLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Old addresses (/history, /schedules, /organization, /dashboard-v2/…) move to their new homes.
  useEffect(() => {
    const current = window.location.pathname + window.location.search + window.location.hash;
    const canonical = canonicalPath(current);
    if (canonical !== current) navigate(canonical, { replace: true, keepScroll: true });
  }, [navigate]);

  // Signed-in people skip the sign-in page; signed-out people are sent to it from the workspace.
  useEffect(() => {
    if (currentUser && (route.kind === 'signin' || route.kind === 'signup')) navigate('/dashboard', { replace: true });
    if (!currentUser && route.kind === 'app') {
      try {
        sessionStorage.setItem(NEXT_KEY, window.location.pathname + window.location.search);
      } catch {
        /* Returning to the requested page is optional. */
      }
      navigate('/signin', { replace: true });
    }
  }, [currentUser, route.kind, navigate]);

  const afterSignIn = () => {
    let next = '/dashboard';
    try {
      next = sessionStorage.getItem(NEXT_KEY) || next;
      sessionStorage.removeItem(NEXT_KEY);
      if (hasPendingTarget()) next = '/plans/new';
    } catch {
      /* Fall back to the dashboard. */
    }
    navigate(next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard');
  };

  const handleLogin = (user: SessionUser) => {
    setDemoRole(null);
    queryClient.clear();
    localStorage.setItem('ps_session_user', JSON.stringify(user));
    setCurrentUser(user);
    afterSignIn();
  };

  const handleDemoLogin = async (role: DemoRole) => {
    await queryClient.cancelQueries();
    queryClient.clear();
    setDemoRole(role);
    setCurrentUser(demoUser(role));
    afterSignIn();
  };

  const handleLogout = async () => {
    await queryClient.cancelQueries();
    if (getDemoRole()) {
      setDemoRole(null);
      setCurrentUser(null);
      queryClient.clear();
      navigate('/signin');
      return;
    }
    try {
      await trpcClient.auth.logout.mutate();
    } catch {
      /* The local session is cleared either way. */
    }
    clearSessionCredentials();
    localStorage.removeItem('ps_session_user');
    setCurrentUser(null);
    queryClient.clear();
    navigate('/');
  };

  const signedIn = !!currentUser;
  let page: React.ReactNode;
  switch (route.kind) {
    case 'home':
      page = <HomePage signedIn={signedIn} />;
      break;
    case 'signin':
    case 'signup':
      page = signedIn ? <AppLoading /> : <AuthPage mode={route.kind} onLogin={handleLogin} onDemoLogin={handleDemoLogin} />;
      break;
    case 'docs':
      page = <DocsPage signedIn={signedIn} />;
      break;
    case 'faq':
      page = <FaqPage signedIn={signedIn} />;
      break;
    case 'privacy':
      page = <PrivacyPage signedIn={signedIn} />;
      break;
    case 'share':
      page = <SharePage token={route.token} />;
      break;
    case 'notfound':
      page = <NotFoundPage signedIn={signedIn} />;
      break;
    case 'app':
      page = currentUser ? <Workspace user={currentUser} route={route} onLogout={handleLogout} /> : <AppLoading />;
      break;
  }

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider value={{ route, navigate }}>
          <React.Suspense fallback={<AppLoading />}>{page}</React.Suspense>
          <AnalyticsConsent />
        </RouterProvider>
      </QueryClientProvider>
    </trpc.Provider>
  );
}

