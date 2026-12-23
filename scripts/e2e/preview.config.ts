// vite preview for the browser run (e2e/local.ts --browser): the built web app, with /api
// forwarded to the in-process API, as the server's own pages.ts does in Docker. Two runs on one machine need
// their own ports: E2E_WEB_PORT and E2E_API_PORT.
import { fileURLToPath } from "node:url";
import base from "../../apps/web/vite.config.ts";

export default {
  ...base,
  root: fileURLToPath(new URL("../../apps/web", import.meta.url)),
  preview: {
    host: "127.0.0.1",
    port: Number(process.env.E2E_WEB_PORT ?? 5173),
    strictPort: true,
    proxy: { "/api": `http://127.0.0.1:${process.env.E2E_API_PORT ?? "8100"}` },
  },
};
