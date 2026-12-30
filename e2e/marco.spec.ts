import { test, expect } from "@playwright/test";
test("«Saltar al contenido» aparece arriba al enfocarlo y lleva al main", async ({
  page,
}) => {
  await page.goto("/analisis");
  const saltar = page.getByRole("link", { name: "Saltar al contenido" });
  await expect(saltar).not.toBeInViewport();
  await page.keyboard.press("Tab");
  await expect(saltar).toBeFocused();
  const caja = await saltar.boundingBox();
  expect(caja!.x).toBe(16);
  expect(caja!.y).toBeLessThan(80);
  await page.keyboard.press("Enter");
  await expect(page.locator("main#contenido")).toBeFocused();
});

test("«Saltar al contenido» no se queda sobre el encabezado al bajar", async ({
  page,
}) => {
  await page.goto("/oportunidades");
  await expect(page.locator("#panel-compras")).toBeVisible();
  const saltar = page.getByRole("link", { name: "Saltar al contenido" });
  await page.keyboard.press("Tab");
  await expect(saltar).toBeFocused();
  await expect(saltar).toBeInViewport();
  await page.mouse.move(200, 500);
  await page.mouse.wheel(0, 600);
  await expect(saltar).not.toBeInViewport();
  await expect(page.locator("header .brand")).toBeInViewport();
  // Con Tab hacia atrás, la página sube y se ve entero.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(saltar).toBeFocused();
  await expect(saltar).toBeInViewport({ ratio: 1 });
});

test("«MCP» e «Inicio» de la ruta miden 44 × 44 px o más", async ({ page }) => {
  for (const ruta of [
    "/oportunidades/25454005",
    "/analisis/proceso/29921414",
  ]) {
    await page.goto(ruta);
    // La ficha llega después de «Cargando…».
    await expect(page.locator(".migas a").first()).toBeVisible();
    const enlaces = [page.locator(".migas a").first()];
    if (page.viewportSize()!.width >= 900) {
      enlaces.push(page.locator(".top > .nav").getByText("MCP"));
    }
    for (const enlace of enlaces) {
      const caja = await enlace.boundingBox();
      expect(caja!.width).toBeGreaterThanOrEqual(44);
      expect(caja!.height).toBeGreaterThanOrEqual(44);
    }
  }
});

test("«Ver concursos» se omite solo en la lista de concursos", async ({
  page,
}) => {
  const boton = page
    .locator("header a.btn")
    .filter({ hasText: "Ver concursos" });
  await page.goto("/oportunidades");
  await expect(boton).toHaveCount(0);
  for (const ruta of ["/oportunidades/25454005", "/analisis", "/"]) {
    await page.goto(ruta);
    await expect(boton).toBeVisible();
  }
});

test("fuente, enlaces y pie", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".franja")).toContainText("Última carga");
  const pie = page.locator("footer");
  await expect(pie).toContainText("Adjudicado no es pagado");
  await expect(pie.getByText("Alertas por correo")).toBeVisible();
  await expect(pie.getByText("Servidor MCP")).toHaveAttribute("href", /npmjs/);
  await page.goto("/analisis#calc");
  await expect
    .poll(() =>
      page.locator("#calc").evaluate((el) => el.getBoundingClientRect().top),
    )
    .toBeGreaterThanOrEqual(64);
});

test("Metodología desde Privacidad deja la sección debajo del encabezado", async ({
  page,
}) => {
  await page.goto("/privacidad");
  const encabezado = page.getByRole("banner");
  if (page.viewportSize()!.width < 900) {
    await encabezado.locator("summary").click();
  }
  await encabezado.getByRole("link", { name: "Metodología" }).click();
  await expect(page).toHaveURL(/\/analisis#calc$/);
  await expect(async () => {
    const borde = await page
      .locator("#calc")
      .evaluate((el) => el.getBoundingClientRect().top);
    expect(borde).toBeGreaterThanOrEqual(64);
    expect(borde).toBeLessThanOrEqual(200);
  }).toPass({ timeout: 15000 });
});

// Chromium ya no dibuja ese marcador, pero conserva la regla que lo oculta en
// Safari 18.0: se busca la que le toca al «Menú».
test("«Menú» oculta el marcador nativo de Safari", async ({ page }) => {
  await page.goto("/privacidad");
  const display = await page.locator("header summary").evaluate((el) => {
    const marcador = "::-webkit-details-marker";
    return Array.from(document.styleSheets)
      .flatMap((hoja) => Array.from(hoja.cssRules))
      .filter((regla) => regla instanceof CSSStyleRule)
      .filter((regla) =>
        regla.selectorText
          .split(",")
          .some(
            (s) =>
              s.includes(marcador) &&
              el.matches(s.replace(marcador, "").trim()),
          ),
      )
      .map((regla) => regla.style.display);
  });
  expect(display).toContain("none");
});

test("Escape vuelve al menú a 320", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  const resumen = page.locator("header summary");
  await resumen.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.locator("details.menu-v7 a").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(resumen).toBeFocused();
  await expect(
    page.getByText("Ver concursos", { exact: true }).first(),
  ).toBeHidden();
});
test.describe("sin JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("el menú abre a 320", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto("/privacidad");
    await expect(page.locator(".franja")).not.toContainText("Última carga");
    await page.locator("header summary").click();
    await expect(page.locator("header details a")).toHaveCount(4);
    await expect(page.locator("header details a").last()).toBeVisible();
  });
});
for (const ancho of [344, 359]) {
  test(`marca y menú sin botón de concursos a ${ancho}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "390", "mide por debajo de 390");
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto("/analisis");
    const marca = page.locator("header .brand");
    await expect(marca).toHaveAccessibleName("Radar Guatecompras");
    await expect(page.locator("header summary")).toBeVisible();
    await expect(page.locator("header .btn")).toBeHidden();
  });
}

for (const [ancho, nombre] of [
  [599, "Radar"],
  [600, "Radar Guatecompras"],
] as const) {
  test(`marca a ${ancho}: «${nombre}»`, async ({ page }, info) => {
    test.skip(info.project.name !== "390", "mide alrededor de 600");
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto("/analisis");
    const completo = page.locator("header .brand .full");
    await expect(completo).toBeVisible({ visible: nombre !== "Radar" });
  });
}
