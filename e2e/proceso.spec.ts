import { expect, test } from "@playwright/test";

/** Adjudicado, 5 ofertas; código IGSS 10578; 3 adjudicaciones; sin ofertas. */
const PROCESOS = [
  ["adjudicado", "29921414"],
  ["igss", "32132468"],
  ["lotes", "32555628"],
  ["sin-ofertas", "32390556"],
] as const;

for (const [nombre, nog] of PROCESOS) {
  test(`proceso ${nombre}: sin desplazamiento horizontal`, async ({
    page,
  }, info) => {
    await page.goto(`/analisis/proceso/${nog}`);
    await expect(page.locator("h1")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const { scroll, cliente } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      cliente: document.documentElement.clientWidth,
    }));
    expect(scroll).toBeLessThanOrEqual(cliente);
    // La tabla de ofertas cabe sin scroll propio.
    for (const tabla of await page.locator("table").all()) {
      const ancho = await tabla.evaluate((el) => ({
        tabla: el.scrollWidth,
        caja: el.parentElement?.clientWidth ?? 0,
      }));
      expect(ancho.tabla).toBeLessThanOrEqual(ancho.caja);
    }
    await page.screenshot({
      path: `e2e/resultados/capturas/proceso-${nombre}-${info.project.name}.png`,
      fullPage: true,
      style: "nextjs-portal { display: none }",
    });
  });
}

test("vuelve al análisis con los filtros con que llegó", async ({ page }) => {
  const volver = page.getByRole("link", { name: "Volver a tu búsqueda" });
  await page.goto("/analisis/proceso/29921414?rubro=salud&modalidad=cd");
  await expect(volver).toHaveAttribute(
    "href",
    "/analisis?rubro=salud&modalidad=cd",
  );
  await page.goto("/analisis/proceso/29921414");
  await expect(page.locator("h1")).toBeVisible();
  await expect(volver).toHaveCount(0);
  await expect(
    page
      .getByRole("navigation", { name: "Ruta de navegación" })
      .getByRole("link", { name: "Análisis" }),
  ).toHaveAttribute("href", "/analisis");
});

test("NOG inexistente: no encontrado", async ({ page }) => {
  const respuesta = await page.goto("/analisis/proceso/1");
  expect(respuesta?.status()).toBe(404);
});
