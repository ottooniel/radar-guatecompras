import { defineConfig } from "@playwright/test";
import { AHORA, SECRETO, urlBase } from "./e2e/entorno";

const PUERTO = 3100;
const ANCHOS = [390, 768, 1000, 1440];

export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e/resultados",
  // `next dev` compila al primer pedido.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  use: { baseURL: `http://localhost:${PUERTO}`, locale: "es-GT" },
  projects: ANCHOS.map((ancho) => ({
    name: String(ancho),
    use: { viewport: { width: ancho, height: 900 } },
    // ponytail: el diseño solo trae captura a 1000 de Explorar; las demás
    // vistas se suman a 1000 cuando tengan referencia.
    ...(ancho === 1000 ? { testMatch: "explorar.spec.ts" } : {}),
  })),
  webServer: {
    // Desarrollo y no `next start`: en producción se ignora RADAR_AHORA.
    command: `pnpm --filter @radar-guatecompras/web exec next dev -p ${PUERTO}`,
    url: `http://localhost:${PUERTO}/oportunidades`,
    timeout: 120_000,
    env: {
      DATABASE_URL: urlBase(),
      RADAR_AHORA: AHORA,
      // Aunque haya llave en apps/web/.env.local, e2e nunca manda correos.
      CORREO_PROVEEDOR: "archivo",
      ALERTAS_ABIERTAS: "1",
      ALERTAS_SECRETO: SECRETO,
    },
  },
});
