// vite preview for the browser run (e2e/local.ts --browser): the built web app, with /api
// forwarded to the in-process API on port 8100, as the nginx config does in Docker.
import { fileURLToPath } from "node:url";
import base from "../../apps/web/vite.config.ts";

export default {
  ...base,
  root: fileURLToPath(new URL("../../apps/web", import.meta.url)),
  preview: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:8100" },
  },
};
