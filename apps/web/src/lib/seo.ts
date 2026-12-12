/**
 * Search and sharing metadata for every route. Pure data and functions with no
 * DOM or React imports: the browser uses it to update the <head> on navigation,
 * and vite.config.ts uses it at build time to write a page per public route,
 * sitemap.xml and robots.txt.
 */
import type { AppTab, Route } from './routes';

export const SITE_NAME = 'Ratecap';
/** Production origin. Set VITE_SITE_URL when the site moves to its own domain. */
export const DEFAULT_SITE_URL = 'https://ratecap.vercel.app';
export const OG_IMAGE = { path: '/og/ratecap.png', width: 1200, height: 630, alt: 'Ratecap: put your API under load before your users do.' };
export const THEME_COLOR = '#1b2428';

export interface PageMeta {
  title: string;
  description: string;
  /** Canonical path. Pages without one (sign-in states, workspace, private reports) are not indexed. */
  path?: string;
  index: boolean;
  /** Social card image, as a site path. Defaults to OG_IMAGE. */
  image?: { path: string; width: number; height: number; alt: string };
}

export interface PublicPage extends PageMeta {
  path: string;
  /** Short name for breadcrumbs. */
  name: string;
  /** Source files whose last commit date becomes the sitemap's lastmod. */
  sources: string[];
  /** Vite manifest key of the page's code, preloaded so the page renders without a request waterfall. */
  entry?: string;
  /** Output file in dist, relative. */
  file: string;
}

const DESCRIPTION =
  "Load-test an API you're allowed to test. Ratecap sends capped load, never past the rate limit you set, and returns a scored readiness report you can share.";

export const HOME: PublicPage = {
  path: '/',
  name: 'Home',
  file: 'index.html',
  title: 'Ratecap · Load-test your API with a hard rate limit',
  description: DESCRIPTION,
  index: true,
  entry: 'src/site/HomePage.tsx',
  sources: ['apps/web/src/site/HomePage.tsx', 'apps/web/src/site/faqData.ts'],
};

export const PUBLIC_PAGES: PublicPage[] = [
  HOME,
  {
    path: '/docs',
    name: 'Documentation',
    file: 'docs.html',
    title: 'Ratecap docs: presets, limits and readiness scoring',
    description:
      'How a Ratecap load test works: authorizing a target, the four presets, platform limits, how the readiness score is weighted, reports, schedules and team roles.',
    index: true,
    entry: 'src/site/DocsPage.tsx',
    sources: ['apps/web/src/site/DocsPage.tsx', 'apps/web/src/lib/readiness.ts'],
  },
  {
    path: '/faq',
    name: 'Questions',
    file: 'faq.html',
    title: 'Load testing questions and answers · Ratecap',
    description:
      'Answers about what Ratecap tests, where the traffic comes from, testing production safely, API keys, limits, scheduling and how to read a readiness score.',
    index: true,
    entry: 'src/site/FaqPage.tsx',
    sources: ['apps/web/src/site/FaqPage.tsx', 'apps/web/src/site/faqData.ts'],
  },
  {
    path: '/privacy',
    name: 'Privacy policy',
    file: 'privacy.html',
    title: 'Privacy policy · Ratecap',
    description:
      'What Ratecap collects when you sign in and run tests, how Google sign-in data is used, which services handle it, cookies, and how to ask for deletion.',
    index: true,
    entry: 'src/site/PrivacyPage.tsx',
    sources: ['apps/web/src/site/PrivacyPage.tsx'],
  },
  {
    path: '/share/sample',
    name: 'Sample report',
    file: 'share/sample.html',
    title: 'Sample load test report · Ratecap',
    description:
      'An example Ratecap readiness report built from illustrative data: the verdict, measured latency and errors, how the score was built and the limits that applied.',
    index: true,
    entry: 'src/site/SharePage.tsx',
    sources: ['apps/web/src/site/SharePage.tsx', 'apps/web/src/app/components/Certificate.tsx'],
  },
  {
    path: '/signup',
    name: 'Create an account',
    file: 'signup.html',
    title: 'Create your account · Ratecap',
    description:
      'Create a Ratecap account to register an API you may test, run a capped smoke test and get a scored readiness report. Or open the read-only demo first.',
    index: true,
    entry: 'src/site/AuthPage.tsx',
    sources: ['apps/web/src/site/AuthPage.tsx'],
  },
  {
    path: '/signin',
    name: 'Sign in',
    file: 'signin.html',
    title: 'Sign in · Ratecap',
    description: 'Sign in to your Ratecap workspace, or open the read-only demo.',
    // Sign-in has nothing worth a search result; links on it are still followed.
    index: false,
    entry: 'src/site/AuthPage.tsx',
    sources: ['apps/web/src/site/AuthPage.tsx'],
  },
];

const TAB_TITLES: Record<AppTab, string> = {
  overview: 'Overview',
  targets: 'Targets',
  plans: 'Plans',
  runs: 'Runs',
  reports: 'Reports',
  settings: 'Settings',
};

export const NOT_FOUND: PageMeta = {
  title: 'Page not found · Ratecap',
  description: 'There is no page at this address.',
  index: false,
};

export function pageByPath(path: string) {
  return PUBLIC_PAGES.find(page => page.path === path);
}

/** Metadata for a route. Workspace pages, private reports and unknown addresses are never indexed. */
export function metaForRoute(route: Route): PageMeta {
  switch (route.kind) {
    case 'home':
      return HOME;
    case 'docs':
    case 'faq':
    case 'privacy':
    case 'signin':
    case 'signup':
      return pageByPath(`/${route.kind}`)!;
    case 'share':
      if (route.token === 'sample') return pageByPath('/share/sample')!;
      return { title: 'Shared report · Ratecap', description: 'A Ratecap readiness report shared by link.', index: false };
    case 'notfound':
      return NOT_FOUND;
    case 'app': {
      const name = route.page === 'new' ? (route.params.planId ? 'Edit test' : 'New test') : TAB_TITLES[route.tab];
      return { title: `${name} · Ratecap`, description: DESCRIPTION, index: false };
    }
  }
}

export function absoluteUrl(siteUrl: string, path: string) {
  return new URL(path, siteUrl).toString();
}

export function robotsContent(meta: PageMeta) {
  return meta.index ? 'index, follow, max-image-preview:large' : 'noindex, follow';
}
