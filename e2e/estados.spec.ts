import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";

async function sinDesborde(page: Page, ancho: number) {
  const medida = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(medida.scroll).toBeLessThanOrEqual(ancho);
  expect(medida.scroll).toBeLessThanOrEqual(medida.inner);
}

for (const [nombre, ruta, volver] of [
  ["detalle", "/oportunidades/12345678", "/oportunidades"],
  ["proceso", "/analisis/proceso/12345678", "/analisis"],
] as const) {
  test(`NOG fuera de Radar en ${nombre}: 404, qué pasó y dónde buscarlo`, async ({
    page,
  }, info) => {
    const respuesta = await page.goto(ruta);
    expect(respuesta?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "El NOG 12345678 no está en Radar" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        // El fixture tiene un solo mes cargado.
        "Radar guarda el último mes y carga una vez al día.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Buscarlo en Guatecompras/ }),
    ).toHaveAttribute(
      "href",
      "https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=12345678",
    );
    await expect(
      page.getByRole("link", { name: "Volver", exact: true }),
    ).toHaveAttribute("href", volver);
    await expect(page.locator(".rg .top")).toHaveCount(1);
    await sinDesborde(page, info.project.use.viewport!.width);
    const { violations } = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      .analyze();
    expect(violations).toEqual([]);
    await page.screenshot({
      path: `e2e/resultados/capturas/fuera-de-radar-${nombre}-${info.project.name}.png`,
      fullPage: true,
      style: "nextjs-portal { display: none }",
    });
  });
}

for (const ruta of [
  "/no-existe",
  "/oportunidades/abc",
  "/analisis/no-existe",
] as const) {
  test(`404 general ${ruta}: no encontramos esta página`, async ({
    page,
  }, info) => {
    const respuesta = await page.goto(ruta);
    expect(respuesta?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "No encontramos esta página" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Ir a Oportunidades" }),
    ).toHaveAttribute("href", "/oportunidades");
    await expect(
      page.getByRole("link", { name: "Volver al Inicio" }),
    ).toHaveAttribute("href", "/");
    await expect(page.locator(".rg .top")).toHaveCount(1);
    await sinDesborde(page, info.project.use.viewport!.width);
    const { violations } = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      .analyze();
    expect(violations).toEqual([]);
    await page.screenshot({
      path: `e2e/resultados/capturas/no-encontrada-${ruta.replaceAll("/", "-")}-${info.project.name}.png`,
      fullPage: true,
      style: "nextjs-portal { display: none }",
    });
  });
}

test("estados: sin desborde a 320, 768, 1000 y 1440", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "recorre los anchos desde 390");
  for (const ruta of [
    "/no-existe",
    "/oportunidades/12345678",
    "/analisis/proceso/12345678",
  ] as const) {
    await page.goto(ruta);
    for (const ancho of [320, 768, 1000, 1440]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await sinDesborde(page, ancho);
    }
  }
});

for (const [ruta, detalle] of [
  ["/oportunidades?vista=foo", "La pestaña “foo” no existe."],
  ["/analisis?pestana=foo", "La pestaña “foo” no existe."],
] as const) {
  test(`enlace no válido ${ruta}: en palabras de la página`, async ({
    page,
  }) => {
    await page.goto(ruta);
    const alerta = page.getByRole("alert").filter({ hasText: "enlace" });
    await expect(alerta).toContainText("Ese enlace no es válido.");
    await expect(alerta).toContainText(detalle);
    await expect(alerta).not.toContainText(/vista|pestana/);
    const { violations } = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      .analyze();
    expect(violations).toEqual([]);
  });
}

test.describe("sin JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("el detalle muestra el título y los tres paneles sin aviso", async ({
    page,
  }) => {
    await page.goto("/oportunidades/25454005");
    await expect(page.locator("h1")).toBeVisible();
    for (const id of ["compras", "ofertas", "datos"])
      await expect(page.locator("#" + id)).toBeVisible();
    await expect(page.locator("body")).not.toContainText(
      "Esta página necesita JavaScript.",
    );
  });
  test("/analisis muestra el buscador y el aviso sin JavaScript", async ({
    page,
  }) => {
    await page.goto("/analisis");
    await expect(
      page.getByRole("heading", { name: "Análisis de compras públicas" }),
    ).toBeVisible();
    await expect(page.locator(".tablero textarea")).toBeVisible();
    await expect(page.locator(".tablero noscript .aviso-js")).toHaveText(
      "Esta página necesita JavaScript.",
    );
    await expect(page.locator(".tablero noscript .aviso-js")).toBeVisible();
    await expect(page.getByRole("status")).toHaveCount(0);
  });
  for (const [ruta, titulo] of [
    ["/oportunidades", "Concursos abiertos"],
    ["/analisis/proceso/29921414", "Ficha del proceso"],
  ] as const) {
    test(`${ruta} avisa que necesita JavaScript`, async ({ page }) => {
      await page.goto(ruta);
      await expect(page.locator("noscript h1")).toHaveText(titulo);
      // getByText no busca dentro de <noscript>: se toma el párrafo directo.
      const aviso = page.locator("noscript .aviso-js");
      await expect(aviso).toHaveText("Esta página necesita JavaScript.");
      await expect(aviso).toBeVisible();
      // Ni el esqueleto, ni «Cargando…», ni aria-busy quedan a la vista.
      await expect(page.locator(".sk-carga")).toBeHidden();
      await expect(page.getByRole("status")).toHaveCount(0);
    });
  }
  test("una dirección que no existe se ve completa", async ({ page }) => {
    const respuesta = await page.goto("/no-existe");
    expect(respuesta?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "No encontramos esta página" }),
    ).toBeVisible();
  });
  test("Inicio no muestra el aviso", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible();
    await expect(
      page.getByText("Esta página necesita JavaScript."),
    ).toHaveCount(0);
  });
});
