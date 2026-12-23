import { test, expect } from "@playwright/test";
import { revisar } from "./revisar-cierre";
for (const [nombre, nog, dice] of [
  ["abierta", "28873629", "Vigente, recibe ofertas."],
  ["cerrada", "30534224", "Vigente en los datos cargados."],
] as const) {
  test(`ficha de Análisis ${nombre}: la fecha en la línea de tiempo`, async ({
    page,
  }) => {
    await page.goto(`/analisis/proceso/${nog}`);
    const linea = page.locator("section", {
      has: page.locator("#h-tl"),
    });
    await expect(linea).toContainText(dice);
    await expect(linea).toContainText("Fecha publicada en los datos abiertos.");
    await revisar(page, `analisis-${nombre}`);
  });
}
