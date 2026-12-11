/**
 * Build step for search engines and link previews. The site is a single-page
 * app, so without this every address would serve the same <head>. After Vite
 * writes the bundle, this plugin:
 *
 * - writes one HTML file per public page (index.html, docs.html, …) with that
 *   page's title, description, canonical link, robots directive, Open Graph and
 *   X card tags, structured data, and preloads for the page's own code;
 * - writes shells for the workspace (app.html), private share links
 *   (share.html) and unknown addresses (404.html), all marked noindex;
 * - generates sitemap.xml and robots.txt from the same page table.
 *
 * vercel.json maps each address to its file. tests/seo.test.ts checks the two agree.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin, Rollup } from 'vite';
import { APP_ROUTE_PATHS } from '../src/lib/routes';
import { HOME, NOT_FOUND, OG_IMAGE, PUBLIC_PAGES, SITE_NAME, absoluteUrl, robotsContent, type PageMeta, type PublicPage } from '../src/lib/seo';
import { FAQ_GROUPS } from '../src/site/faqData';

interface Options {
  siteUrl: string;
  googleVerification?: string;
  bingVerification?: string;
  repoRoot: string;
}

const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const jsonLd = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

function lastModified(repoRoot: string, sources: string[]) {
  try {
    const date = execFileSync('git', ['log', '-1', '--format=%cs', '--', ...sources], { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  } catch {
    return null; // No git history in this build environment: leave lastmod out rather than guess.
  }
}

function structuredData(page: PageMeta | PublicPage, siteUrl: string) {
  const home = absoluteUrl(siteUrl, '/');
  const organization = {
    '@type': 'Organization',
    '@id': `${home}#organization`,
    name: SITE_NAME,
    url: home,
    logo: { '@type': 'ImageObject', url: absoluteUrl(siteUrl, '/brand/icon-512.png'), width: 512, height: 512 },
  };
  if (page === HOME) {
    return [
      {
        '@context': 'https://schema.org',
        '@graph': [
          organization,
          { '@type': 'WebSite', '@id': `${home}#website`, name: SITE_NAME, url: home, inLanguage: 'en', publisher: { '@id': `${home}#organization` } },
          {
            '@type': 'WebApplication',
            name: SITE_NAME,
            url: home,
            description: page.description,
            applicationCategory: 'DeveloperApplication',
            operatingSystem: 'Web browser',
            browserRequirements: 'Requires JavaScript',
            publisher: { '@id': `${home}#organization` },
          },
        ],
      },
    ];
  }
  if (!page.path || !page.index) return [];
  const blocks: unknown[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: SITE_NAME, item: home },
        { '@type': 'ListItem', position: 2, name: 'name' in page ? page.name : page.title, item: absoluteUrl(siteUrl, page.path) },
      ],
    },
  ];
  if (page.path === '/faq') {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      url: absoluteUrl(siteUrl, '/faq'),
      mainEntity: FAQ_GROUPS.flatMap(group =>
        group.items.map(item => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: { '@type': 'Answer', text: item.answer.join(' ') },
        })),
      ),
    });
  }
  return blocks;
}

function headTags(page: PageMeta, siteUrl: string) {
  const image = page.image ?? OG_IMAGE;
  const url = page.path ? absoluteUrl(siteUrl, page.path) : null;
  const tags = [
    `<meta name="robots" content="${robotsContent(page)}" />`,
    page.index && url ? `<link rel="canonical" href="${escape(url)}" />` : '',
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:title" content="${escape(page.title)}" />`,
    `<meta property="og:description" content="${escape(page.description)}" />`,
    url ? `<meta property="og:url" content="${escape(url)}" />` : '',
    `<meta property="og:image" content="${escape(absoluteUrl(siteUrl, image.path))}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="${image.width}" />`,
    `<meta property="og:image:height" content="${image.height}" />`,
    `<meta property="og:image:alt" content="${escape(image.alt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escape(page.title)}" />`,
    `<meta name="twitter:description" content="${escape(page.description)}" />`,
    `<meta name="twitter:image" content="${escape(absoluteUrl(siteUrl, image.path))}" />`,
    `<meta name="twitter:image:alt" content="${escape(image.alt)}" />`,
    ...structuredData(page, siteUrl).map(jsonLd),
  ];
  return tags.filter(Boolean);
}

/** The page's own chunk, the chunks it imports and its CSS, so they load alongside the entry instead of after it. */
function preloads(bundle: Rollup.OutputBundle, entry: string | undefined) {
  if (!entry) return [];
  const chunks = Object.values(bundle).filter((item): item is Rollup.OutputChunk => item.type === 'chunk');
  const mainEntry = chunks.find(chunk => chunk.isEntry);
  const alreadyLoaded = new Set([mainEntry?.fileName, ...(mainEntry?.imports ?? [])]);
  const endsWithEntry = (id: string | null) => !!id && id.replace(/\\/g, '/').endsWith(entry);
  // A lazily loaded page is usually its own chunk; Rollup may also fold it into a shared one.
  const page = chunks.find(chunk => endsWithEntry(chunk.facadeModuleId)) ?? chunks.find(chunk => chunk.moduleIds.some(endsWithEntry));
  if (!page) throw new Error(`seo-pages: no chunk for ${entry}`);
  const js: string[] = [];
  const css = new Set<string>();
  const visit = (fileName: string) => {
    if (alreadyLoaded.has(fileName) || js.includes(fileName)) return;
    const chunk = bundle[fileName] as Rollup.OutputChunk | undefined;
    if (!chunk || chunk.type !== 'chunk') return;
    js.push(fileName);
    chunk.viteMetadata?.importedCss.forEach(file => css.add(file));
    chunk.imports.forEach(visit);
  };
  visit(page.fileName);
  return [
    // Preloaded, not applied: applying it here would hold back the first paint. The page's
    // own import applies it (Vite waits for it) before the page renders, so nothing flashes.
    ...[...css].map(file => `<link rel="preload" as="style" crossorigin href="/${file}" />`),
    ...js.map(file => `<link rel="modulepreload" crossorigin href="/${file}" />`),
  ];
}

function renderPage(template: string, page: PageMeta, extra: string[]) {
  let html = template
    .replace(/<title>[^<]*<\/title>/, `<title>${escape(page.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${escape(page.description)}" />`);
  if (!html.includes(`<title>${escape(page.title)}</title>`)) throw new Error('seo-pages: index.html is missing its <title>');
  html = html.replace(/\s*<\/head>/, `\n    ${extra.join('\n    ')}\n  </head>`);
  return html;
}

export function seoPages(options: Options): Plugin {
  const { siteUrl } = options;
  return {
    name: 'ratecap-seo-pages',
    apply: 'build',
    enforce: 'post',
    writeBundle(output, bundle) {
      const outDir = output.dir!;
      const templateAsset = bundle['index.html'] as Rollup.OutputAsset | undefined;
      if (!templateAsset) throw new Error('seo-pages: index.html was not built');
      const template = String(templateAsset.source);

      const font = Object.keys(bundle).find(file => /archivo-latin-wdth-normal-[\w-]+\.woff2$/.test(file));
      const common = font ? [`<link rel="preload" as="font" type="font/woff2" crossorigin href="/${font}" />`] : [];
      const verification = [
        options.googleVerification ? `<meta name="google-site-verification" content="${escape(options.googleVerification)}" />` : '',
        options.bingVerification ? `<meta name="msvalidate.01" content="${escape(options.bingVerification)}" />` : '',
      ].filter(Boolean);

      const write = (file: string, html: string) => {
        const target = path.join(outDir, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, html);
      };

      for (const page of PUBLIC_PAGES) {
        const extra = [...(page === HOME ? verification : []), ...headTags(page, siteUrl), ...common, ...preloads(bundle, page.entry)];
        write(page.file, renderPage(template, page, extra));
      }
      const shells: { file: string; meta: PageMeta; entry?: string }[] = [
        { file: '404.html', meta: NOT_FOUND, entry: 'src/site/NotFoundPage.tsx' },
        { file: 'share.html', meta: { title: 'Shared report · Ratecap', description: 'A Ratecap readiness report shared by link.', index: false }, entry: 'src/site/SharePage.tsx' },
        { file: 'app.html', meta: { title: 'Workspace · Ratecap', description: HOME.description, index: false }, entry: 'src/app/Workspace.tsx' },
      ];
      for (const shell of shells) write(shell.file, renderPage(template, shell.meta, [...headTags(shell.meta, siteUrl), ...common, ...preloads(bundle, shell.entry)]));

      const urls = PUBLIC_PAGES.filter(page => page.index).map(page => {
        const lastmod = lastModified(options.repoRoot, page.sources);
        return `  <url>\n    <loc>${escape(absoluteUrl(siteUrl, page.path))}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ''}\n  </url>`;
      });
      write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);

      // A Disallow line covers everything under it, so /plans/new needs no line of its own.
      const privatePaths = [...new Set(APP_ROUTE_PATHS)].filter(route => !APP_ROUTE_PATHS.some(other => other !== route && route.startsWith(`${other}/`))).sort();
      write(
        'robots.txt',
        [
          '# Public pages are open to every crawler. The signed-in workspace and the API are not.',
          'User-agent: *',
          'Allow: /',
          ...privatePaths.map(route => `Disallow: ${route}`),
          'Disallow: /api/',
          'Disallow: /trpc/',
          '',
          `Sitemap: ${absoluteUrl(siteUrl, '/sitemap.xml')}`,
          '',
        ].join('\n'),
      );
    },
  };
}
