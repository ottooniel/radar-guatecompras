import { expect, test, type Page } from "@playwright/test";

async function sinDesplazamiento(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const { scroll, cliente } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(cliente);
}

const IGSS =
  "/analisis?entidad=2342855&modalidad=Compra+Directa+con+Oferta+Electr%C3%B3nica+%28Art.+43+LCE+Inciso+b%29&rubro=Salud+e+insumos+hospitalarios";

for (const [nombre, ruta] of [
  ["sin-filtros", "/analisis"],
  ["igss", IGSS],
  ["unidad", "/analisis?pestana=unidad"],
  ["pocos", "/analisis?unidad=281-2"],
  ["sin-resultados", "/analisis?desde=2025-01&hasta=2025-03"],
] as const) {
  test(`explorar ${nombre}: sin desplazamiento horizontal`, async ({
    page,
  }, info) => {
    await page.goto(ruta);
    await expect(page.locator("h1")).toHaveText("Analiza compras públicas");
    await sinDesplazamiento(page);
    await page.screenshot({
      path: `e2e/resultados/capturas/explorar-${nombre}-${info.project.name}.png`,
      fullPage: true,
      style: "nextjs-portal { display: none }",
    });
  });
}

test("las cuatro pestañas muestran su conteo", async ({ page }) => {
  await page.goto("/analisis");
  const pestanas = page.getByRole("tab");
  await expect(pestanas).toHaveCount(4);
  for (const pestana of await pestanas.all()) {
    await expect(pestana).toBeVisible();
    await expect(pestana.locator(".n")).toBeVisible();
    await expect(pestana.locator(".n")).toHaveText(/^\d[\d,]*$/);
  }
});

test("las pestañas se mueven con flechas", async ({ page }) => {
  await page.goto("/analisis");
  await page.getByRole("tab", { selected: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/pestana=unidad/);
  await expect(page.getByRole("tab", { selected: true })).toContainText(
    "Unidad",
  );
  await expect(page.getByRole("tab", { selected: true })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page).toHaveURL(/pestana=producto/);
  await page.keyboard.press("Home");
  await expect(page).not.toHaveURL(/pestana=/);
});

test("quitar una ficha cambia la URL y los resultados", async ({ page }) => {
  await page.goto("/analisis?unidad=52-154");
  const procesos = page.getByRole("tab").first().locator(".n");
  await expect(procesos).toHaveText("6");
  await page.getByRole("link", { name: "Quitar filtro Unidad" }).click();
  await expect(page).toHaveURL(/\/analisis$/);
  await expect(procesos).not.toHaveText("6");
});

test("el error del filtro marca aria-invalid en el campo", async ({ page }) => {
  await page.goto("/analisis");
  await page.getByRole("button", { name: "Filtro" }).click();
  await page.getByLabel("Filtrar por").selectOption("unidad");
  const valor = page.getByLabel("Valor");
  await valor.fill("zzzz no existe");
  await page.getByRole("button", { name: "Agregar" }).click();
  await expect(valor).toHaveAttribute("aria-invalid", "true");
  const error = page.getByRole("alert").filter({ hasText: "Elige" });
  await expect(error).toContainText("Elige una unidad");
  const id = await error.getAttribute("id");
  await expect(valor).toHaveAttribute("aria-describedby", id ?? "");
  await expect(page).toHaveURL(/\/analisis$/);
});

test("una sugerencia de la base agrega el filtro", async ({ page }) => {
  await page.goto("/analisis");
  await page.getByRole("button", { name: "Filtro" }).click();
  await page.getByLabel("Filtrar por").selectOption("entidad");
  const valor = page.getByLabel("Valor");
  await valor.fill("seguridad social");
  const opcion = page.locator("datalist option").first();
  await expect(opcion).toHaveAttribute("value", /\(2342855\)$/);
  await valor.fill((await opcion.getAttribute("value")) ?? "");
  await page.getByRole("button", { name: "Agregar" }).click();
  await expect(page).toHaveURL(/entidad=2342855/);
  await expect(page.locator(".flt").first()).toContainText("Entidad");
});

test("tocar una barra filtra la tabla", async ({ page }) => {
  await page.goto("/analisis");
  const barra = page.getByRole("button", { name: /^8 a 14 días/ });
  await barra.click();
  await expect(page).toHaveURL(/dias=8-14/);
  await expect(
    page.getByRole("status").filter({ hasText: "8 a 14 días" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^8 a 14 días/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "Quitar este filtro" }).click();
  await expect(page).not.toHaveURL(/dias=/);
});

test("NOG de la tabla lleva a la ficha conservando los filtros", async ({
  page,
}) => {
  await page.goto("/analisis?unidad=52-154");
  const enlace = page.locator("table a").first();
  await expect(enlace).toHaveAttribute(
    "href",
    /^\/analisis\/proceso\/\d+\?unidad=52-154$/,
  );
});

test("filtro inválido: error legible, no un 500", async ({ page }) => {
  const respuesta = await page.goto("/analisis?codigo_igss=abc");
  expect(respuesta?.status()).toBe(200);
  await expect(
    page.getByRole("alert").filter({ hasText: "IGSS" }),
  ).toContainText("El código IGSS va en números");
});

test("guardar búsqueda la lista en el menú del encabezado", async ({
  page,
}) => {
  await page.goto("/analisis?unidad=52-154");
  await page.getByRole("button", { name: "Guardar búsqueda" }).click();
  await expect(
    page.getByRole("button", { name: "Búsqueda guardada" }),
  ).toHaveAttribute("aria-pressed", "true");
  const menu = page
    .getByRole("button", { name: /Búsquedas guardadas|Más opciones/ })
    .filter({ visible: true });
  await menu.click();
  await expect(
    page.getByRole("dialog", { name: "Búsquedas guardadas" }),
  ).toContainText("Unidad");
});

test("Escape cierra «Búsquedas guardadas» y devuelve el foco a su botón", async ({
  page,
}) => {
  await page.goto("/analisis");
  const boton = page
    .getByRole("button", { name: /Búsquedas guardadas|Más opciones/ })
    .filter({ visible: true });
  await boton.click();
  const menu = page.getByRole("dialog", { name: "Búsquedas guardadas" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(boton).toBeFocused();
  await expect(boton).toHaveAttribute("aria-expanded", "false");
});

test("el menú de descarga funciona con teclado y no desborda", async ({
  page,
}) => {
  await page.goto("/analisis");
  const menu = page.locator("summary", { hasText: "Descargar CSV" });
  await menu.focus();
  await page.keyboard.press("Enter");
  const porProceso = page.getByRole("link", { name: "Una fila por proceso" });
  const porProveedor = page.getByRole("link", {
    name: "Una fila por proveedor adjudicado",
  });
  await expect(porProveedor).toBeVisible();
  await sinDesplazamiento(page);
  await page.keyboard.press("Tab");
  await expect(porProceso).toBeFocused();
  await expect(porProceso).toHaveCSS("outline-width", "3px");
  await page.keyboard.press("Tab");
  await expect(porProveedor).toBeFocused();
  for (const enlace of [menu, porProceso, porProveedor]) {
    expect((await enlace.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  await expect(porProveedor).toHaveAttribute(
    "href",
    "/analisis/csv?por=adjudicacion",
  );
  const descarga = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await descarga).suggestedFilename()).toMatch(
    /^radar-adjudicaciones-\d{4}-\d{2}-\d{2}\.csv$/,
  );
});

test("el ejemplo de búsqueda llena la caja y cambia la URL", async ({
  page,
}) => {
  await page.goto("/analisis?entidad=2342855");
  await page
    .getByRole("link", { name: "guantes OR mascarillas OR jeringas" })
    .click();
  await expect(page).toHaveURL(
    /[?&]q=guantes\+OR\+mascarillas\+OR\+jeringas(&|$)/,
  );
  await expect(page).toHaveURL(/entidad=2342855/);
  await expect(page.getByLabel("Tu pregunta")).toHaveValue(
    "guantes OR mascarillas OR jeringas",
  );
});
