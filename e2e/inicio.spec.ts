import { expect, test } from "@playwright/test";

test("inicio: sin desplazamiento horizontal", async ({ page }, info) => {
  const respuesta = await page.goto("/");
  expect(respuesta?.status()).toBe(200);
  await expect(page.locator("h1")).toHaveText(
    "Las compras públicas de Guatemala, a tiempo y en claro",
  );
  await expect(
    page.getByText(/^Hoy hay \d[\d,]* compras? abiertas?/),
  ).toBeVisible();
  await expect(
    page.getByText("Último mes cargado: noviembre de 2026."),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const { scroll, cliente } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(cliente);
  await page.screenshot({
    path: `e2e/resultados/capturas/inicio-${info.project.name}.png`,
    fullPage: true,
    style: "nextjs-portal { display: none }",
  });
});

test("«Tu pregunta» lleva a Análisis con la pregunta", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Tu pregunta").fill("cloro IGSS");
  await page.getByRole("button", { name: "Analizar" }).click();
  await expect(page).toHaveURL(/\/analisis\?q=cloro\+IGSS$/);
  await expect(page.locator("h1")).toHaveText("Analiza compras públicas");
});

test("«Ver compras abiertas» lleva a la bandeja", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Ver compras abiertas" }).click();
  await expect(page).toHaveURL(/\/oportunidades$/);
});
