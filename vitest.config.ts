import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const node = (name: string, root: string) => ({
  test: {
    name,
    root,
    environment: "node" as const,
    include: ["src/**/*.test.ts"],
    testTimeout: 20_000,
    // The first database in a file takes longer than the usual 10 seconds on a busy computer.
    hookTimeout: 60_000,
  },
});

const screens = (name: string, root: string) => ({
  plugins: [react()],
  test: {
    name,
    root,
    environment: "jsdom" as const,
    globals: true,
    testTimeout: 20_000,
    setupFiles: ["@testing-library/jest-dom/vitest"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});

export default defineConfig({
  test: {
    // The server logs a line for each change. Only a failed test's are worth reading.
    silent: "passed-only",
    projects: [
      node("engine", "packages/engine"),
      node("schemas", "packages/schemas"),
      node("checks", "packages/checks"),
      node("diagrams", "packages/diagrams"),
      node("architecture", "packages/architecture"),
      node("assurance", "packages/assurance"),
      node("portfolio", "packages/portfolio"),
      node("api", "apps/api"),
      node("worker", "apps/worker"),
      node("evals", "evals"),
      node("skills", "skills"),
      screens("ui", "packages/ui"),
      screens("web", "apps/web"),
    ],
    coverage: {
      include: ["apps/web/src/**/*.{ts,tsx}"],
      exclude: ["apps/web/src/main.tsx", "apps/web/src/**/*.test.{ts,tsx}"],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
