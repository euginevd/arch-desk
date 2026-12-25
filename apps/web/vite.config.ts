import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Connect, type Plugin } from "vite";

const SHARED = "/packages/ui/";
const PAGES = /^\/(requester|reviewer|admin|sign-in)\/?(\?|$)/;
const repo = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");

/** Each portal's address opens the one app, as apps/api/src/pages.ts does in an install. */
const onePage: Connect.NextHandleFunction = (request, _response, next) => {
  if (PAGES.test(request.url ?? "")) request.url = "/app/";
  next();
};
const portalPages: Plugin = {
  name: "portal-pages",
  configureServer: ({ middlewares }) => void middlewares.use(onePage),
  configurePreviewServer: ({ middlewares }) => void middlewares.use(onePage),
};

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
  // Where the portals' files are. People open them at /requester, /reviewer and /admin.
  base: "/app/",
  plugins: [react(), portalPages, sharedFiles],
  // Served as source, so an edit to it reloads like the app's own code.
  optimizeDeps: { exclude: ["@arch-desk/ui"] },
  server: {
    port: 5173,
    proxy: { "/api": "http://127.0.0.1:8100" },
  },
});
