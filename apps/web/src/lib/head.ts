/**
 * Keeps the document <head> in step with the current route: title, description,
 * canonical link, robots directive and social cards. The static pages written at
 * build time start with the same values, so nothing changes for the first page.
 */
import { DEFAULT_SITE_URL, OG_IMAGE, SITE_NAME, absoluteUrl, robotsContent, type PageMeta } from './seo';

export const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined) || DEFAULT_SITE_URL;

function setMeta(attribute: 'name' | 'property', key: string, content: string | null) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (content === null) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.content = content;
}

function setCanonical(href: string | null) {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (href === null) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement('link');
    element.rel = 'canonical';
    document.head.appendChild(element);
  }
  element.href = href;
}

export function applyHead(meta: PageMeta) {
  document.title = meta.title;
  setMeta('name', 'description', meta.description);
  setMeta('name', 'robots', robotsContent(meta));
  const url = meta.path ? absoluteUrl(SITE_URL, meta.path) : null;
  setCanonical(meta.index && url ? url : null);
  const image = meta.image ?? OG_IMAGE;
  setMeta('property', 'og:site_name', SITE_NAME);
  setMeta('property', 'og:type', 'website');
  setMeta('property', 'og:title', meta.title);
  setMeta('property', 'og:description', meta.description);
  setMeta('property', 'og:url', url);
  setMeta('property', 'og:image', absoluteUrl(SITE_URL, image.path));
  setMeta('property', 'og:image:alt', image.alt);
  setMeta('name', 'twitter:card', 'summary_large_image');
  setMeta('name', 'twitter:title', meta.title);
  setMeta('name', 'twitter:description', meta.description);
}
