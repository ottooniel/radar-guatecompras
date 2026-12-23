import { test, expect } from "@playwright/test";
import { crearCliente } from "../packages/etl/src/postgres";
import { urlBase } from "./entorno";
test("sin errores en consola al cargar /oportunidades", async ({ page }) => {
  const errores: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errores.push(m.text());
  });
  page.on("pageerror", (e) => errores.push(e.message));
  await page.goto("/oportunidades");
  await page.waitForLoadState("networkidle");
  expect(errores).toEqual([]);
});

test.describe("montos de la bandeja", () => {
  // La base de e2e no tiene una compra abierta con 5 o más parecidas:
  // 31947042 (6 parecidas) se reabre solo aquí. workers: 1, así que ninguna
  // otra prueba la ve abierta.
  let antes = "";
  const estado = async (valor: string) => {
    const db = crearCliente(urlBase());
    await db.connect();
    try {
      const fila = await db.query<{ status_detail: string }>(
        "SELECT status_detail FROM tenders WHERE nog = 31947042",
      );
      await db.query(
        "UPDATE tenders SET status_detail = $1 WHERE nog = 31947042",
        [valor],
      );
      return fila.rows[0]!.status_detail;
    } finally {
      await db.end();
    }
  };
  test.beforeAll(async () => {
    antes = await estado("Vigente");
  });
  test.afterAll(async () => {
    await estado(antes);
  });

  test("la fila explica el monto sin gráfica", async ({ page }) => {
    await page.goto("/oportunidades?vista=todas&por=50");
    const monto = page.locator("#compra-31947042 .it-dat");
    await expect(monto).toContainText("La mitad de 6 compras");
    await expect(monto).toContainText("Mediana");
    await expect(monto.locator(".plot")).toHaveCount(0);
  });
});
