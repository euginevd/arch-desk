import js from "@eslint/js";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

/** Screens run in a browser and have accessibility rules. Everything else runs on Node. */
const SCREENS = ["apps/web/**/*.{ts,tsx}", "packages/ui/**/*.{ts,tsx}"];

export default defineConfig(
  {
    ignores: [
      "**/dist",
      "**/coverage",
      "test-results",
      "scripts",
      "docs",
      "skills/*/arch-desk",
      "packages/factory/template",
      "packages/factory/sandbox",
    ],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  {
    files: SCREENS,
    extends: [jsxA11y.flatConfigs.strict, reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
  },
  { files: ["apps/home/**/*.js"], languageOptions: { globals: globals.browser } },
  { files: ["**/*.js"], extends: [tseslint.configs.disableTypeChecked] },
);
