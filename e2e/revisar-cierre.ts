/** Cierre publicado (fechas en sembrar.ts; «hoy» es el 24 nov, 12:00 p. m.). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

export async function revisar(page: Page, nombre: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `e2e/resultados/capturas/cierre-${nombre}-${test.info().project.name}.png`,
    fullPage: true,
    style: "nextjs-portal { display: none }",
  });
  const { violations } = await new AxeBuilder({ page })
    .exclude("nextjs-portal")
    .analyze();
  expect(violations).toEqual([]);
  // A 320 solo se mide una vez, desde el ancho de celular.
  const anchos = test.info().project.name === "390" ? [390, 320] : [null];
  for (const ancho of anchos) {
    if (ancho !== null) {
      await page.setViewportSize({ width: ancho, height: 800 });
    }
    const { scroll, cliente } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      cliente: document.documentElement.clientWidth,
    }));
    expect(scroll, `${ancho ?? "ancho del proyecto"}`).toBeLessThanOrEqual(
      cliente,
    );
  }
}
