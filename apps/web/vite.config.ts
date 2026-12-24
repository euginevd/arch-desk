import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const SHARED = "/packages/ui/";
const repo = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");

/**
 * index.html links to the logo in packages/ui. A build follows the link, and this lets the dev
 * server do the same.
 */
const sharedFiles: Plugin = {
  name: "shared-files",
  configureServer(server) {
    server.middlewares.use((request, _response, next) => {
      const [, asked] = request.url?.split(/^\/app(?=\/packages\/)/) ?? [];
      if (asked?.startsWith(SHARED)) request.url = `/app/@fs${repo}${asked}`;
      next();
    });
  },
};

export default defineConfig({
  // The All portals page is at the top of the site (apps/home), and the portals are behind it.
  base: "/app/",
  plugins: [react(), sharedFiles],
  // Served as source, so an edit to it reloads like the app's own code.
  optimizeDeps: { exclude: ["@arch-desk/ui"] },
  server: {
    port: 5173,
    proxy: { "/api": "http://127.0.0.1:8100" },
  },
});
