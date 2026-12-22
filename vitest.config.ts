import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const node = (name: string, root: string) => ({
  test: {
    name,
    root,
    environment: "node" as const,
    include: ["src/**/*.test.ts"],
    testTimeout: 20_000,
  },
});

export default defineConfig({
  test: {
    projects: [
      node("engine", "packages/engine"),
      node("schemas", "packages/schemas"),
      node("assurance", "teams/assurance"),
      node("api", "apps/api"),
      {
        plugins: [react()],
        test: {
          name: "web",
          root: "apps/web",
          environment: "jsdom",
          globals: true,
          testTimeout: 20_000,
          setupFiles: ["@testing-library/jest-dom/vitest"],
          include: ["src/**/*.test.{ts,tsx}"],
        },
      },
    ],
    coverage: {
      include: ["apps/web/src/**/*.{ts,tsx}"],
      exclude: ["apps/web/src/main.tsx", "apps/web/src/**/*.test.{ts,tsx}"],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
