import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { esperarHidratacion } from "./hidratacion";

async function revisar(page: Page, ancho: number) {
  await page.evaluate(() => document.fonts.ready);
  const { scroll, cliente } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(cliente);
  expect(scroll).toBeLessThanOrEqual(ancho);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function irPorEncabezado(page: Page, nombre: string) {
  const cabeza = page.getByRole("banner");
  if ((page.viewportSize()?.width ?? 0) < 900) {
    await cabeza.locator("summary").click();
  }
  await cabeza.getByRole("link", { name: nombre, exact: true }).click();
}

test("recorrido entre vistas sin recargar", async ({ page }, info) => {
  test.skip(
    info.project.name !== "390" && info.project.name !== "1440",
    "el recorrido corre a 390 y 1440",
  );
  const ancho = page.viewportSize()!.width;

  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  await esperarHidratacion(page);
  await revisar(page, ancho);

  await irPorEncabezado(page, "Oportunidades");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Concursos abiertos",
  );
  await revisar(page, ancho);

  await page.locator(".it-t a").first().click();
  await expect(page).toHaveURL(/\/oportunidades\/\d+/);
  await expect(page.locator("h1")).toBeVisible();
  await revisar(page, ancho);

  await page
    .getByRole("link", { name: "Recibir concursos como este por correo" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Crea tu alerta",
  );
  await revisar(page, ancho);

  await irPorEncabezado(page, "Análisis");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Análisis de compras públicas",
  );
  await revisar(page, ancho);

  await page.getByRole("link", { name: "Ver todos los procesos" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Análisis de compras públicas",
  );
  await revisar(page, ancho);

  await page.locator("table a.pn").first().click();
  await expect(page).toHaveURL(/\/analisis\/proceso\/\d+/);
  await expect(page.locator("h1")).toBeVisible();
  await revisar(page, ancho);

  await page
    .getByRole("navigation", { name: "Proyecto" })
    .getByRole("link", { name: "Privacidad" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Privacidad",
  );
  await revisar(page, ancho);

  await page.goBack();
  await expect(page).toHaveURL(/\/analisis\/proceso\/\d+/);
  await expect(page.locator("h1")).toBeVisible();
  await revisar(page, ancho);

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Análisis de compras públicas",
  );
  await revisar(page, ancho);

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Análisis de compras públicas",
  );
  await revisar(page, ancho);

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Crea tu alerta",
  );
  await revisar(page, ancho);

  await page.goBack();
  await expect(page).toHaveURL(/\/oportunidades\/\d+/);
  await expect(page.locator("h1")).toBeVisible();
  await revisar(page, ancho);

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Concursos abiertos",
  );
  await revisar(page, ancho);

  await page.goBack();
  await expect(page.locator("h1")).toBeVisible();
  await revisar(page, ancho);
});

test("los enlaces internos del encabezado y el pie responden y las anclas llegan", async ({
  page,
  request,
}, info) => {
  test.skip(
    info.project.name !== "390" && info.project.name !== "1440",
    "se revisa a 390 y 1440",
  );
  await page.goto("/");
  const internos = await page
    .locator("header a[href], footer a[href]")
    .evaluateAll((nodos) =>
      nodos
        .map((n) => (n as HTMLAnchorElement).getAttribute("href") ?? "")
        .filter((href) => href.startsWith("/")),
    );
  for (const href of [...new Set(internos)]) {
    const respuesta = await request.get(href.split("#")[0] || "/");
    expect(respuesta.status(), href).toBeLessThan(400);
  }

  await page.goto("/#mcp");
  await expect(page.locator("#mcp")).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Asistentes de IA" }),
  ).toHaveAttribute("aria-selected", "true");

  await page.goto("/analisis#calc");
  await expect(page.locator("#calc")).toBeVisible();
  await expect
    .poll(() =>
      page.locator("#calc").evaluate((el) => el.getBoundingClientRect().top),
    )
    .toBeGreaterThanOrEqual(64);
});
