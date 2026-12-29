import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const raiz = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^server-only$/,
        replacement: path.join(raiz, "test/server-only.ts"),
      },
      {
        find: /^@\//,
        replacement: `${path.join(raiz, "apps/web")}/`,
      },
    ],
  },
  test: {
    environment: "node",
    globalSetup: ["test/global-setup.ts"],
    testTimeout: 15_000,
    include: [
      "packages/**/*.test.ts",
      "apps/**/*.test.ts",
      "apps/**/*.test.tsx",
    ],
    passWithNoTests: false,
  },
});
