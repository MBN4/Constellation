import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig({
  root: "web",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": path.resolve(process.cwd(), "web/src") },
  },
  build: {
    outDir: path.resolve(process.cwd(), "web/dist"),
    emptyOutDir: true,
    // Split the heavy, rarely-changing libraries so the app shell and each
    // workspace stay small and cacheable across deploys.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (/framer-motion|motion-dom|motion-utils/.test(id)) return "motion";
          if (/\/react\/|react-dom|scheduler\//.test(id)) return "react";
          if (/react-markdown|remark-|rehype-|highlight\.js|micromark|mdast|hast|unified|unist|vfile/.test(id)) {
            return "markdown";
          }
          if (/lucide-react/.test(id)) return "icons";
          return "vendor";
        },
      },
    },
  },
  server: { middlewareMode: true },
});
