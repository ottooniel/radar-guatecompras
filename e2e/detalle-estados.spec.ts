import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("carga interna del detalle: esqueleto ocupado y accesible", async ({
  page,
}) => {
  const ruta = "/oportunidades/25454005";
  // Intercepta solo el primer tramo de la respuesta, antes del detalle.
  await page.route(ruta, async (route) => {
    const response = await route.fetch({
      headers: { ...route.request().headers(), "sec-fetch-dest": "empty" },
    });
    const html = await response.text();
    const corte = html.indexOf('<div hidden id="S:');
    await route.fulfill({
      response,
      body: corte < 0 ? html : html.slice(0, corte) + "</body></html>",
    });
  });
  await page.goto(ruta);
  const carga = page.locator(".sk-carga");
  await expect(carga).toHaveAttribute("aria-busy", "true");
  await expect(carga.getByRole("status")).toHaveText("Cargando…");
  await expect(carga.locator(".sk").first()).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page })
    .include(".sk-carga")
    .analyze();
  expect(violations).toEqual([]);
});

test("sin parecidas se mantienen las tres pestañas y la ficha de Análisis", async ({
  page,
}) => {
  await page.goto("/oportunidades/28873629");
  await expect(page.locator(".esp")).toContainText("Ninguna compra");
  await expect(page.locator("#compras")).toBeVisible();
  await page.getByRole("tab", { name: "Ofertas y plazos" }).click();
  await expect(page.locator("#ofertas")).toContainText("Sin datos suficientes");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#datos a")).toHaveAttribute(
    "href",
    "/analisis/proceso/28873629",
  );
  await expect(page).toHaveURL(/#datos$/);
});
