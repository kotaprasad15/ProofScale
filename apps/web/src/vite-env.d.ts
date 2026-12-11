/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** Public origin used in canonical links, social cards and the sitemap. Defaults to https://ratecap.vercel.app. */
  readonly VITE_SITE_URL?: string;
  /** GA4 Measurement ID (G-XXXXXXXXXX). Analytics stays off when unset. */
  readonly VITE_GA_MEASUREMENT_ID?: string;
  /** Content of Google's "HTML tag" verification method, if used instead of the HTML file. */
  readonly VITE_GOOGLE_SITE_VERIFICATION?: string;
  /** Content of Bing Webmaster Tools' msvalidate.01 meta tag. */
  readonly VITE_BING_SITE_VERIFICATION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
