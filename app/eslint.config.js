import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: [".wrangler/"] },
  js.configs.recommended,
  { files: ["src/**/*.js"], languageOptions: { globals: globals.serviceworker } },
  { files: ["public/**/*.js"], languageOptions: { globals: globals.browser } },
  // Loaded as classic scripts, not as modules.
  { files: ["public/theme.js", "public/figure.js"], languageOptions: { sourceType: "script" } },
];
