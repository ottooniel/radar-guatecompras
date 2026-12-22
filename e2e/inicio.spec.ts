import { expect, test } from "@playwright/test";
import { esperarHidratacion } from "./hidratacion";

test("inicio: sin desplazamiento horizontal", async ({ page }, info) => {
  const respuesta = await page.goto("/");
  expect(respuesta?.status()).toBe(200);
  // v6.2: abre con la búsqueda y la lista de ayer, sin héroe.
  await expect(page.locator("h1")).toHaveText("¿Qué le vendes al Estado?");
  await expect(
    page.getByRole("heading", {
      name: "Compras directas y cotizaciones desde ayer, 23 de noviembre",
    }),
  ).toBeVisible();
  await expect(page.locator(".hoy li").first()).toBeVisible();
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

test("la búsqueda de Inicio lleva a la bandeja con lo que vendes", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Producto o servicio").fill("mejoramiento");
  await page.getByRole("button", { name: "Buscar concursos" }).click();
  await expect(page).toHaveURL(/\/oportunidades\?q=mejoramiento/);
  await expect(page.locator("h1")).toHaveText("Concursos abiertos");
});

test.describe("sin JS", () => {
  test.use({ javaScriptEnabled: false });

  test("Inicio manda un solo departamento", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Producto o servicio").fill("mejoramiento");
    await page.locator("select[name=departamento]").selectOption("Escuintla");
    await page.getByRole("button", { name: "Buscar concursos" }).click();
    await expect(page).toHaveURL(
      /\/oportunidades\?q=mejoramiento&departamento=Escuintla$/,
    );
  });
});

test("«Ver los N concursos abiertos» lleva a la bandeja", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("link", { name: /^Ver los \d+ concursos abiertos$/ })
    .click();
  await expect(page).toHaveURL(/\/oportunidades$/);
});

test("las sugerencias de Inicio pegan la coma y el punto", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "el salto se ve a 390");
  await page.goto("/");
  const texto = await page.locator(".ej").innerText();
  expect(texto).not.toMatch(/ ,/);
  expect(texto).not.toMatch(/ \./);
  expect(texto.replace(/\s+/g, " ")).toMatch(
    /cloro, papelería o aire acondicionado\./,
  );
});

test("Inicio enlaza a Análisis para quien analiza compras", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .locator(".mas")
    .getByRole("link", { name: /Análisis/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/analisis$/);
});

const FRASES = "equipo de cómputo, bolsas para basura";

test("Inicio lleva a crear la alerta con lo escrito", async ({ page }) => {
  await page.goto("/");
  const enlace = page.getByRole("link", { name: /^Recibe por correo/ });
  await esperarHidratacion(page, ".avisame a");
  expect((await enlace.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.getByLabel("Producto o servicio").fill(FRASES);
  const vista = page.waitForRequest("**/oportunidades/alerta/vista");
  await enlace.click();
  await expect(page).toHaveURL(/\/oportunidades\/alerta\?vendes=[^&]+$/);
  await expect(page.getByLabel("¿Qué vendes?")).toHaveValue(FRASES);
  // Cada frase entera: partida trae compras que no tienen que ver.
  expect((await vista).postDataJSON()).toMatchObject({
    palabras: ["equipo de cómputo", "bolsas para basura"],
  });
});
