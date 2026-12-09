// Lint ciblé : règles qui détectent de vrais bugs (pas de style — Prettier s'en charge).
import tsParser from "@typescript-eslint/parser";
import reactHooks from "eslint-plugin-react-hooks";

export default [
  { ignores: ["node_modules/**", ".next/**", "vendor/**", "public/**"] },
  {
    files: ["**/*.{ts,tsx,js,mjs}"],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: "latest", sourceType: "module", ecmaFeatures: { jsx: true } },
    },
    plugins: { "react-hooks": reactHooks },
    rules: {
      // Hooks React appelés après un return ou dans une condition : plantage à l'exécution
      "react-hooks/rules-of-hooks": "error",
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "no-self-assign": "error",
      "no-dupe-else-if": "error",
    },
  },
  // Frontière front / back : les paquets ne dépendent ni de Next.js, ni de React, ni de l'application web.
  {
    files: ["packages/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*", "react", "react-dom", "react/*"],
              message: "Les paquets restent indépendants de Next.js et de React.",
            },
            {
              group: ["**/app/**", "**/components/**", "**/lib/**"],
              message: "Un paquet n'importe pas l'application web.",
            },
          ],
        },
      ],
    },
  },
  // Le code partagé tourne aussi dans le navigateur : il n'importe pas la logique serveur.
  {
    files: ["packages/shared/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["@landpro/core", "@landpro/core/*"], message: "@landpro/shared ne dépend pas de @landpro/core." },
            {
              group: ["next", "next/*", "react", "react-dom", "react/*"],
              message: "Les paquets restent indépendants de Next.js et de React.",
            },
            {
              group: ["node:*", "fs", "path", "crypto"],
              message: "@landpro/shared doit fonctionner dans le navigateur.",
            },
          ],
        },
      ],
    },
  },
];
