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

/**
 * El tablero y Explorar llevan el mismo h1 y el mismo título de página: cada
 * uno se reconoce por lo suyo. Next quita y vuelve a poner el <title> al
 * navegar, así que la revisión se repite hasta que asienta; una falla real
 * sigue fallando.
 */
async function revisarAnalisis(
  page: Page,
  ancho: number,
  vista: "tablero" | "procesos",
) {
  const alListado = page.getByRole("link", { name: "Ver todos los procesos" });
  if (vista === "procesos") {
    await expect(page).toHaveURL(/pestana=procesos/);
    await expect(page.locator("table a.pn").first()).toBeVisible();
    await expect(alListado).toHaveCount(0);
  } else {
    await expect(page).toHaveURL(/\/analisis$/);
    await expect(alListado).toBeVisible();
    await expect(page.locator("table a.pn")).toHaveCount(0);
  }
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Análisis de compras públicas",
  );
  await expect(() => revisar(page, ancho)).toPass({ timeout: 10_000 });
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
  await revisarAnalisis(page, ancho, "tablero");

  await page.getByRole("link", { name: "Ver todos los procesos" }).click();
  await revisarAnalisis(page, ancho, "procesos");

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
  await revisarAnalisis(page, ancho, "procesos");

  await page.goBack();
  await revisarAnalisis(page, ancho, "tablero");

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

test("dos pestañas: guardar en una no borra lo de la otra (#100)", async ({
  page: a,
  context,
}, info) => {
  test.skip(info.project.name !== "1440", "no depende del ancho");
  const b = await context.newPage();
  const concursos = (page: Page) =>
    page.locator("ol.items").getByRole("button", { name: /^Guardar:/ });
  for (const page of [a, b]) {
    await page.goto("/oportunidades");
    await esperarHidratacion(page);
  }
  await concursos(a).first().click();
  await irPorEncabezado(a, "Análisis");
  await expect(
    a.getByRole("link", { name: "Ver todos los procesos" }),
  ).toBeVisible();
  // En A ya no hay nada que oiga la lista de concursos.
  await expect(
    b.locator("ol.items").getByRole("button", { name: /^Guardada:/ }),
  ).toHaveCount(1);
  await concursos(b).first().click();
  await irPorEncabezado(a, "Oportunidades");
  await expect(
    a.locator("ol.items").getByRole("button", { name: /^Guardada:/ }),
  ).toHaveCount(2);
  await concursos(a).first().click();
  await b.reload();
  await expect(
    b.locator("ol.items").getByRole("button", { name: /^Guardada:/ }),
  ).toHaveCount(3);
});

test("dos pestañas: guardar una búsqueda no borra la de la otra (#100)", async ({
  page: a,
  context,
}, info) => {
  test.skip(info.project.name !== "1440", "no depende del ancho");
  const b = await context.newPage();
  const guardar = async (page: Page) => {
    await page.getByRole("button", { name: "Guardar búsqueda" }).click();
    await expect(
      page.getByRole("button", { name: "Búsqueda guardada" }),
    ).toBeVisible();
  };
  await a.goto("/analisis?unidad=52-154");
  await esperarHidratacion(a);
  await guardar(a);
  await irPorEncabezado(a, "Oportunidades");
  await expect(a.getByRole("heading", { level: 1 })).toHaveText(
    "Concursos abiertos",
  );
  // En A ya no hay nada que oiga la lista de búsquedas.
  await b.goto("/analisis?q=hospital");
  await esperarHidratacion(b);
  await guardar(b);
  await irPorEncabezado(a, "Análisis");
  await a.getByRole("link", { name: "Ver todos los procesos" }).click();
  await guardar(a);
  await b.reload();
  await esperarHidratacion(b);
  await b.getByRole("button", { name: "Búsquedas guardadas" }).click();
  await expect(b.locator("#menu-busquedas li")).toHaveCount(3);
});
