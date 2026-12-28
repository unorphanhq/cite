import js from "@eslint/js";
import ts from "typescript-eslint";

const names = (list) => Object.fromEntries(list.split(" ").map((name) => [name, "readonly"]));

export default ts.config(
  { ignores: ["dist/"] },
  js.configs.recommended,
  {
    files: ["src/**/*.ts"],
    extends: [ts.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      // Event listeners may be async. They report their own errors.
      "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: false }],
      // Used only where a pattern has already matched, so the part is known to be there.
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  { rules: { eqeqeq: ["error", "always", { null: "ignore" }], "prefer-const": "error" } },
  // The library must also run outside a browser.
  {
    files: ["src/lib/**"],
    rules: { "no-restricted-globals": ["error", "document", "window", "navigator", "location", "chrome", "browser"] },
  },
  {
    files: ["scripts/**", "test/**", "*.js"],
    languageOptions: {
      globals: names(
        "URL AbortSignal Response fetch setTimeout clearTimeout crypto structuredClone console process document chrome navigator innerWidth Event",
      ),
    },
    rules: { "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }] },
  },
);
