import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import { DEFAULT_SITE_URL } from "./src/lib/seo";
import { seoPages } from "./vite-plugins/seo-pages";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, here, "VITE_");
  return {
    plugins: [
      react(),
      seoPages({
        siteUrl: env.VITE_SITE_URL || DEFAULT_SITE_URL,
        googleVerification: env.VITE_GOOGLE_SITE_VERIFICATION,
        bingVerification: env.VITE_BING_SITE_VERIFICATION,
        repoRoot: path.resolve(here, "../.."),
      }),
    ],
    define: {
      "process.env": {}
    },
    server: {
      port: 3000,
      proxy: {
        "/api": { target: "http://localhost:3001", changeOrigin: true },
        "/trpc": {
          target: "http://localhost:3001",
          changeOrigin: true
        }
      }
    }
  };
});
