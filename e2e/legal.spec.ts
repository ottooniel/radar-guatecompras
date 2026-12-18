import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const [ruta, titulo] of [
  ["/privacidad", "Privacidad"],
  ["/terminos", "Términos de uso"],
] as const) {
  test(`${titulo}: se lee sin desborde y pasa axe`, async ({ page }, info) => {
    await page.goto(ruta);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(titulo);
    const ancho = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(ancho).toBeLessThanOrEqual(info.project.use.viewport!.width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({
      path: `e2e/resultados/capturas/legal-${ruta.slice(1)}-${info.project.name}.png`,
      fullPage: true,
    });
  });
}

test("el pie enlaza a Privacidad y Términos con 44 px", async ({ page }) => {
  await page.goto("/oportunidades");
  const pie = page.locator("footer");
  for (const nombre of ["Privacidad", "Términos de uso"]) {
    const enlace = pie.getByRole("link", { name: nombre, exact: true });
    const caja = await enlace.boundingBox();
    expect(caja!.height).toBeGreaterThanOrEqual(44);
  }
  // Con teclado: a 390 el botón de herramientas de `next dev` tapa el pie.
  await pie.getByRole("link", { name: "Privacidad", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/privacidad$/);
});
