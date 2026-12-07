import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
// @ts-ignore - build helper runs in Node, outside the browser TypeScript project.
import { buildBoardUiStyles } from '../../scripts/build-boardui.mjs';

export default defineConfig({
  plugins: [react(), {
    name: 'ratecap-boardui-preview',
    async buildStart() { await buildBoardUiStyles(); },
    async handleHotUpdate({ file }) {
      if (file.includes('/dashboard-v2/') && /\.[jt]sx?$/.test(file)) await buildBoardUiStyles();
    }
  }],
  define: {
    "process.env": {}
  },
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          motion: ["framer-motion"],
          charts: ["recharts"]
        }
      }
    }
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
});
