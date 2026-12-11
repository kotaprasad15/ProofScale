import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { APP_ROUTE_PATHS, parseRoute } from '../src/lib/routes';
import { PUBLIC_PAGES, metaForRoute } from '../src/lib/seo';

const vercel = JSON.parse(fs.readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8')) as {
  rewrites: { source: string; destination: string }[];
  redirects: { source: string; destination: string }[];
};
const rewriteFor = (source: string) => vercel.rewrites.find(rule => rule.source === source)?.destination;

test('every public page has its own file and a rewrite to it', () => {
  for (const page of PUBLIC_PAGES) {
    if (page.path === '/') continue;
    assert.equal(rewriteFor(page.path), `/${page.file}`, `vercel.json should rewrite ${page.path}`);
  }
});

test('every workspace address is served the app shell', () => {
  for (const path of APP_ROUTE_PATHS) assert.equal(rewriteFor(path), '/app.html', `vercel.json should rewrite ${path}`);
  assert.equal(rewriteFor('/share/:token'), '/share.html');
});

test('a sample report rule comes before the private share rule', () => {
  const sources = vercel.rewrites.map(rule => rule.source);
  assert.ok(sources.indexOf('/share/sample') < sources.indexOf('/share/:token'));
});

test('titles and descriptions are unique and a sensible length', () => {
  const titles = PUBLIC_PAGES.map(page => page.title);
  const descriptions = PUBLIC_PAGES.map(page => page.description);
  assert.equal(new Set(titles).size, titles.length);
  assert.equal(new Set(descriptions).size, descriptions.length);
  for (const page of PUBLIC_PAGES) {
    assert.ok(page.title.length >= 15 && page.title.length <= 60, `${page.path} title is ${page.title.length} characters`);
    assert.ok(page.description.length >= 50 && page.description.length <= 160, `${page.path} description is ${page.description.length} characters`);
  }
});

test('only public pages are indexed', () => {
  assert.equal(metaForRoute(parseRoute('/')).index, true);
  assert.equal(metaForRoute(parseRoute('/share/sample')).index, true);
  assert.equal(metaForRoute(parseRoute('/signin')).index, false);
  assert.equal(metaForRoute(parseRoute('/share/private-token')).index, false);
  assert.equal(metaForRoute(parseRoute('/dashboard')).index, false);
  assert.equal(metaForRoute(parseRoute('/missing')).index, false);
});

test('old addresses parse as the page they redirect to', () => {
  assert.deepEqual(parseRoute('/history'), { kind: 'app', tab: 'reports', page: 'index', params: { view: 'trends' } });
  assert.equal(vercel.redirects.find(rule => rule.source === '/home')?.destination, '/');
});
