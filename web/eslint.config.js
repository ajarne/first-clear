import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["node_modules", "data", "league", "playwright-report", "test-results"] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: "module" },
    rules: {
      "no-shadow": "error",
      "no-var": "error",
      "prefer-const": "error",
      eqeqeq: ["error", "always", { null: "ignore" }],
      complexity: ["error", 30],
      "max-depth": ["error", 4],
    },
  },
  { files: ["js/**/*.js"], languageOptions: { globals: globals.browser } },
  { files: ["sw.js"], languageOptions: { globals: globals.serviceworker } },
  { files: ["*.js", "tests/**/*.js"], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
