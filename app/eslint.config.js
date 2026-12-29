import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: [".wrangler/"] },
  js.configs.recommended,
  { files: ["src/**/*.js"], languageOptions: { globals: globals.serviceworker } },
  { files: ["public/**/*.js"], languageOptions: { globals: globals.browser } },
  // Loaded as a classic script in <head>, not as a module.
  { files: ["public/theme.js"], languageOptions: { sourceType: "script" } },
];
