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
      if (request.url?.startsWith(SHARED)) request.url = `/@fs${repo}${request.url}`;
      next();
    });
  },
};

export default defineConfig({
  plugins: [react(), sharedFiles],
  // Served as source, so an edit to it reloads like the app's own code.
  optimizeDeps: { exclude: ["@arch-desk/ui"] },
  server: {
    port: 5173,
    proxy: { "/api": "http://127.0.0.1:8100" },
  },
});
