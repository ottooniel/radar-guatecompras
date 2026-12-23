import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier";
import tseslint from "typescript-eslint";

const archivosWeb = ["apps/web/**/*.{js,jsx,mjs,ts,tsx,mts,cts}"];
const archivosPaquetes = [
  "packages/**/*.ts",
  "test/**/*.ts",
  "vitest.config.ts",
  "playwright.config.ts",
  "e2e/**/*.ts",
];

function soloEnWeb(configs) {
  return configs.map((config) => {
    const claves = Object.keys(config);
    const soloIgnora = claves.every(
      (clave) => clave === "ignores" || clave === "name",
    );
    if (soloIgnora) {
      return config;
    }
    return {
      ...config,
      files: archivosWeb,
      settings: {
        ...config.settings,
        next: {
          ...config.settings?.next,
          rootDir: "apps/web/",
        },
      },
    };
  });
}

/**
 * Límites de import. La dirección es una sola:
 * packages/core ← apps/web/app ← apps/web/components (solo presentación).
 */
const limitesDeImport = [
  {
    name: "radar/paquetes-sin-apps",
    files: ["packages/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/*", "**/apps/**", "@radar-guatecompras/web"],
              message:
                "Un paquete no importa de apps/. Si la web y el paquete lo necesitan, va en packages/core.",
            },
          ],
        },
      ],
    },
  },
  {
    name: "radar/core-sin-framework",
    files: ["packages/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/*",
                "**/apps/**",
                "@radar-guatecompras/web",
                "next",
                "next/*",
                "react",
                "react-dom",
                "server-only",
              ],
              message:
                "packages/core corre también fuera de Next (alertas, MCP): sin Next ni React.",
            },
            {
              group: ["@radar-guatecompras/etl"],
              message:
                "El motor lee la base; no depende del ETL. Comparte el esquema por las migraciones.",
            },
          ],
        },
      ],
    },
  },
  {
    name: "radar/componentes-sin-base",
    files: ["apps/web/components/**/*.{ts,tsx}"],
    ignores: ["apps/web/components/**/*.test.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "pg",
              message:
                "Los componentes no hablan con la base: reciben datos por props.",
            },
            {
              name: "@/lib/db",
              message:
                "Los componentes no hablan con la base: reciben datos por props.",
            },
            {
              name: "@/lib/actualizacion",
              message:
                "Los componentes no hablan con la base: reciben datos por props.",
            },
            {
              name: "@radar-guatecompras/core/consultas",
              allowTypeImports: true,
              message:
                "Desde un componente, solo tipos de consultas. Las consultas van en app/.",
            },
            {
              name: "@radar-guatecompras/core/oportunidades",
              allowTypeImports: true,
              message:
                "Desde un componente, solo tipos de oportunidades. Las consultas van en app/.",
            },
            {
              name: "@radar-guatecompras/core/conexion",
              message:
                "Los componentes no hablan con la base: reciben datos por props.",
            },
          ],
        },
      ],
    },
  },
  {
    name: "radar/mcp-sin-monorepo",
    files: ["packages/mcp/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@radar-guatecompras/*", "@/*", "**/apps/**"],
              message:
                "El MCP publicado no importa el monorepo: solo llama a la API.",
            },
          ],
        },
      ],
    },
  },
];

export default defineConfig([
  globalIgnores([
    "**/.next/**",
    "**/out/**",
    "**/dist/**",
    "**/coverage/**",
    "e2e/resultados/**",
    "data/**",
    "docs/diseno-v4/**",
    "docs/rediseno-v7/**",
    ".t3-worktrees/**",
    "**/next-env.d.ts",
    "pnpm-lock.yaml",
  ]),
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: archivosPaquetes,
  })),
  ...soloEnWeb(nextVitals),
  ...soloEnWeb(nextTs),
  ...limitesDeImport,
  prettier,
]);
