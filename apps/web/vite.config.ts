import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // Served as source, so an edit to it reloads like the app's own code.
  optimizeDeps: { exclude: ["@arch-desk/ui"] },
  server: {
    port: 5173,
    proxy: { "/api": "http://127.0.0.1:8100" },
  },
});
