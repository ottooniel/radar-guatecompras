import { test, expect } from "@playwright/test";
import { revisar } from "./revisar-cierre";
const LISTA = "/oportunidades?orden=cierre";
test("lista: «Cierran pronto» primero, sin la que ya cerró", async ({
  page,
}) => {
  await page.goto(LISTA);
  const filas = page.locator("li.it");
  for (const [i, texto] of [
    /Cierra hoy, 2:00\sp\.\sm\./,
    /Cierra mañana, 8:00\sa\.\sm\./,
    /Cierra el 26 nov, 9:00\sa\.\sm\. · te quedan 2 días/,
    /Fecha de cierre: consúltala en Guatecompras/,
  ].entries()) {
    await expect(filas.nth(i)).toContainText(texto);
  }
  await expect(page.locator("#compra-30534224")).toHaveCount(0);
  await revisar(page, "lista");
});

test("un grupo que ya cerró lo dice y lleva a todos", async ({ page }) => {
  await page.goto("/oportunidades?grupo=30534224");
  await expect(page.getByText("Estos concursos ya cerraron.")).toBeVisible();
  await revisar(page, "grupo-cerrado");
  await page.getByRole("link", { name: "Ver todos los concursos" }).click();
  await expect(page).not.toHaveURL(/grupo=/);
  await expect(page.locator("li.it").first()).toBeVisible();
});
