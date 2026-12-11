# Search, sharing and analytics

The public site is a single-page app, so search and link-preview support is built at compile time.

## What the build produces

`apps/web/vite-plugins/seo-pages.ts` runs after `vite build` and writes into `apps/web/dist`:

| File | Served at | Indexed |
| --- | --- | --- |
| `index.html` | `/` | yes |
| `docs.html` | `/docs` | yes |
| `faq.html` | `/faq` | yes (with FAQPage structured data) |
| `share/sample.html` | `/share/sample` | yes |
| `signup.html` | `/signup` | yes |
| `signin.html` | `/signin` | no (`noindex, follow`) |
| `share.html` | `/share/:token` | no (meta tag and `X-Robots-Tag` header) |
| `app.html` | workspace pages | no (also disallowed in robots.txt) |
| `404.html` | any unknown address, with status 404 | no |
| `sitemap.xml` | `/sitemap.xml` | lists the indexed pages; `lastmod` comes from git history when available |
| `robots.txt` | `/robots.txt` | allows the site, blocks the workspace, `/api/` and `/trpc/`, names the sitemap |

Each page's title, description, canonical link, robots directive, Open Graph and X card tags come from one table, `apps/web/src/lib/seo.ts`. The browser uses the same table to update the `<head>` during in-app navigation (`src/lib/head.ts`). Root `vercel.json` maps each address to its file; `apps/web/tests/seo.test.ts` fails if the two drift apart.

To add a public page: add it to `PUBLIC_PAGES` in `seo.ts`, add its route in `src/lib/routes.ts`, and add a rewrite in `vercel.json`. The sitemap and robots.txt update themselves on the next build.

## Environment variables (Vercel project → Settings → Environment Variables)

| Variable | Purpose |
| --- | --- |
| `VITE_SITE_URL` | Public origin. Defaults to `https://ratecap.vercel.app`. Change it when the site moves to its own domain. |
| `VITE_GA_MEASUREMENT_ID` | GA4 Measurement ID (`G-…`). Empty means no analytics code loads at all. |
| `VITE_GOOGLE_SITE_VERIFICATION` | Optional: Search Console "HTML tag" token, if you prefer it to the HTML file. |
| `VITE_BING_SITE_VERIFICATION` | Optional: Bing `msvalidate.01` token. |

These are read at build time, so redeploy after changing them.

## Analytics and consent

With a Measurement ID set, visitors see a small notice asking whether visits may be counted. Google Analytics loads only after "Allow"; "No thanks" keeps it off and clears any `_ga` cookies. Browsers that send Global Privacy Control or Do Not Track are never asked and never tracked. Page views are sent once per address, including in-app navigation, with query strings removed and share-link tokens replaced by `/share/:token`. The footer's "Analytics settings" link reopens the notice.

## Manual steps

1. **Google Search Console.** `apps/web/public/google28d75d8959501e07.html` is served at `https://ratecap.vercel.app/google28d75d8959501e07.html`. In Search Console, add a URL-prefix property for `https://ratecap.vercel.app/`, choose HTML file verification and confirm. Then open Sitemaps and submit `sitemap.xml`.
2. **Bing Webmaster Tools.** Sign in at https://www.bing.com/webmasters, choose "Import from Google Search Console" (fastest), or add the site and use the meta-tag method by setting `VITE_BING_SITE_VERIFICATION` and redeploying. Submit `https://ratecap.vercel.app/sitemap.xml`.
3. **GA4.** In Google Analytics create a GA4 property and a Web data stream for `https://ratecap.vercel.app`. In the stream settings, turn off Enhanced measurement's "Page changes based on browser history events" (the site sends its own page views; leaving it on double-counts). Copy the Measurement ID into `VITE_GA_MEASUREMENT_ID` and redeploy.
4. **Custom domain (optional).** Add the domain in Vercel → Domains, set the DNS records Vercel shows, make the bare or `www` host redirect to the other, then set `VITE_SITE_URL` to the chosen origin and redeploy. Add the new origin as a Search Console property too.
