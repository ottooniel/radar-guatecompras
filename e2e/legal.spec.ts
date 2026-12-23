import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function sinDesborde(page: Page, ancho: number) {
  const medida = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(medida.scroll).toBeLessThanOrEqual(ancho);
  expect(medida.scroll).toBeLessThanOrEqual(medida.inner);
}

for (const [ruta, titulo] of [
  ["/privacidad", "Privacidad"],
  ["/terminos", "Términos de uso"],
] as const) {
  test(`${titulo}: se lee sin desborde y pasa axe`, async ({ page }, info) => {
    await page.goto(ruta);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(titulo);
    await expect(
      page.getByRole("navigation", { name: "Documentos legales" }).first(),
    ).toBeVisible();
    await sinDesborde(page, info.project.use.viewport!.width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({
      path: `e2e/resultados/capturas/legal-${ruta.slice(1)}-${info.project.name}.png`,
      fullPage: true,
    });
  });
}

test("Privacidad: el índice lleva a la sección y no la tapa el encabezado", async ({
  page,
}, info) => {
  await page.goto("/privacidad");
  const escritorio = (info.project.use.viewport!.width ?? 0) >= 900;
  if (escritorio) {
    await expect(page.locator(".legal-nav")).toBeVisible();
    await page.locator('.legal-nav a[href="#pv-alerta"]').click();
  } else {
    await expect(page.locator(".legal-mob")).toBeVisible();
    await page.locator(".legal-indice summary").click();
    await page.locator('.legal-indice a[href="#pv-alerta"]').click();
  }
  await expect(page).toHaveURL(/#pv-alerta$/);
  const seccion = page.locator("#pv-alerta");
  await expect(
    seccion.getByRole("heading", { name: "Si creas una alerta" }),
  ).toBeVisible();
  const caja = await seccion.boundingBox();
  const encabezado = await page.locator(".rg .top").boundingBox();
  expect(caja!.y).toBeGreaterThanOrEqual(
    (encabezado?.y ?? 0) + (encabezado?.height ?? 0) - 1,
  );
});

test("Términos: cambia de documento y lista las secciones", async ({
  page,
}, info) => {
  await page.goto("/privacidad");
  const escritorio = (info.project.use.viewport!.width ?? 0) >= 900;
  if (escritorio) {
    await page.locator('.legal-nav a[href="/terminos"]').click();
  } else {
    await page.locator('.legal-docs a[href="/terminos"]').click();
  }
  await expect(page).toHaveURL(/\/terminos$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Términos de uso",
  );
  if (escritorio) {
    await expect(
      page.locator('.legal-nav a[href="/terminos"]'),
    ).toHaveAttribute("aria-current", "page");
    await expect(page.locator('.legal-nav a[href="#tm-que"]')).toBeVisible();
  } else {
    await expect(
      page.locator('.legal-docs a[href="/terminos"]'),
    ).toHaveAttribute("aria-current", "page");
    await page.locator(".legal-indice summary").click();
    await expect(page.locator('.legal-indice a[href="#tm-que"]')).toBeVisible();
  }
});

test("legales: sin desborde a 320, 768, 1000 y 1440", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "recorre los anchos desde 390");
  for (const ruta of ["/privacidad", "/terminos"] as const) {
    await page.goto(ruta);
    for (const ancho of [320, 768, 1000, 1440]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await sinDesborde(page, ancho);
    }
  }
});

test.describe("sin JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("Privacidad: los enlaces de sección siguen funcionando", async ({
    page,
  }) => {
    await page.goto("/privacidad");
    const indice = page.locator(".legal-indice");
    if (await indice.isVisible()) {
      await indice.locator("summary").click();
      await indice.locator('a[href="#pv-cambios"]').click();
    } else {
      await page.locator('.legal-nav a[href="#pv-cambios"]').click();
    }
    await expect(page).toHaveURL(/#pv-cambios$/);
    await expect(
      page.locator("#pv-cambios").getByRole("heading", { name: "Cambios" }),
    ).toBeVisible();
  });
});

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
