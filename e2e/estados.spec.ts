import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

/** Retrasa 3 s cada pedido de navegación del cliente (RSC). */
async function redLenta(page: Page): Promise<void> {
  await page.route("**/*", async (ruta) => {
    if (ruta.request().headers()["rsc"] === "1") {
      await new Promise((listo) => setTimeout(listo, 3000));
    }
    await ruta.continue().catch(() => undefined);
  });
}

/**
 * Milisegundos entre el clic y aria-busy en la zona, medidos en la página
 * (sin la latencia de Playwright).
 */
async function msHastaOcupada(
  page: Page,
  objetivo: Locator,
  zona: string,
): Promise<number> {
  await page.evaluate((id) => {
    const w = window as unknown as { clic?: number; ocupada?: number };
    document.addEventListener(
      "click",
      () => {
        w.clic = performance.now();
      },
      { capture: true, once: true },
    );
    new MutationObserver((_, obs) => {
      if (document.getElementById(id)?.getAttribute("aria-busy") === "true") {
        w.ocupada = performance.now();
        obs.disconnect();
      }
    }).observe(document.body, {
      attributes: true,
      subtree: true,
      attributeFilter: ["aria-busy"],
    });
  }, zona);
  await objetivo.click();
  await expect(page.locator(`#${zona}`)).toHaveAttribute("aria-busy", "true");
  return page.evaluate(() => {
    const w = window as unknown as { clic: number; ocupada: number };
    return w.ocupada - w.clic;
  });
}

test("bandeja en red lenta: la pestaña marca la lista al instante", async ({
  page,
}) => {
  await page.goto("/oportunidades");
  await expect(
    page
      .getByRole("navigation", { name: "Qué concursos ver" })
      .getByRole("link", { name: /Guardados\s*\d+/ }),
  ).toBeVisible();
  await redLenta(page);
  const ms = await msHastaOcupada(
    page,
    page
      .getByRole("navigation", { name: "Qué concursos ver" })
      .getByRole("link", { name: /Nuevos/ }),
    "panel-compras",
  );
  expect(ms).toBeLessThan(200);
  // Al llegar la página nueva, la lista deja de estar ocupada.
  await expect(page).toHaveURL(/vista=nuevas/, { timeout: 15_000 });
  await expect(page.locator("#panel-compras")).not.toHaveAttribute(
    "aria-busy",
    "true",
  );
});

test("explorar en red lenta: quitar un filtro marca los resultados al instante", async ({
  page,
}) => {
  await page.goto("/analisis?unidad=52-154");
  await expect(
    page
      .getByRole("navigation", { name: "Agrupar resultados" })
      .getByRole("link")
      .first(),
  ).toBeVisible();
  await redLenta(page);
  const ms = await msHastaOcupada(
    page,
    page.getByRole("link", { name: "Quitar filtro Unidad" }),
    "resultados",
  );
  expect(ms).toBeLessThan(200);
  await expect(page).toHaveURL(/\/analisis$/, { timeout: 15_000 });
});

test("explorar en red lenta: la pestaña marca los resultados al instante", async ({
  page,
}) => {
  await page.goto("/analisis");
  await expect(
    page
      .getByRole("navigation", { name: "Agrupar resultados" })
      .getByRole("link")
      .first(),
  ).toBeVisible();
  await redLenta(page);
  const ms = await msHastaOcupada(
    page,
    page
      .getByRole("navigation", { name: "Agrupar resultados" })
      .getByRole("link", { name: /unidad/i }),
    "resultados",
  );
  expect(ms).toBeLessThan(200);
});

/**
 * La primera parte del HTML transmitido: el marco y el esqueleto de
 * loading.tsx, antes de que llegue el contenido de la página.
 */
async function soloEsqueleto(page: Page, ruta: string): Promise<void> {
  await page.route(
    (url) => url.pathname === ruta.split("?")[0],
    async (r) => {
      if (r.request().resourceType() !== "document") {
        return r.continue();
      }
      const respuesta = await r.fetch();
      const html = await respuesta.text();
      const corte = html.indexOf('<div hidden id="S:');
      await r.fulfill({
        response: respuesta,
        body: corte === -1 ? html : `${html.slice(0, corte)}</body></html>`,
      });
    },
  );
  await page.goto(ruta);
}

for (const [nombre, ruta] of [
  ["bandeja", "/oportunidades"],
  ["detalle", "/oportunidades/25454005"],
  ["explorar", "/analisis"],
  ["proceso", "/analisis/proceso/29921414"],
] as const) {
  test(`carga de ${nombre}: esqueleto ocupado, «Cargando…» y axe`, async ({
    page,
  }, info) => {
    await soloEsqueleto(page, ruta);
    const carga = page.locator(".sk-carga");
    await expect(carga).toHaveAttribute("aria-busy", "true");
    await expect(carga.getByRole("status")).toHaveText("Cargando…");
    await expect(carga.locator(".sk").first()).toBeVisible();
    // El único h1 es el de la página, cuando llega.
    await expect(page.locator("h1")).toHaveCount(0);
    const { violations } = await new AxeBuilder({ page })
      .include(".sk-carga")
      .analyze();
    expect(violations).toEqual([]);
    await page.screenshot({
      path: `e2e/resultados/capturas/carga-${nombre}-${info.project.name}.png`,
      fullPage: true,
      style: "nextjs-portal { display: none }",
    });
  });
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
  for (const [ruta, titulo] of [
    ["/analisis", "Analiza compras públicas"],
    ["/oportunidades", "Compras abiertas para tu negocio"],
    ["/oportunidades/25454005", "Detalle de la compra"],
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
      page.getByRole("heading", { name: "Página no encontrada" }),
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

test("«Saltar al contenido» aparece arriba al enfocarlo y lleva al main", async ({
  page,
}) => {
  await page.goto("/analisis");
  const saltar = page.getByRole("link", { name: "Saltar al contenido" });
  await expect(saltar).not.toBeInViewport();
  await page.keyboard.press("Tab");
  await expect(saltar).toBeFocused();
  const caja = await saltar.boundingBox();
  expect([caja!.x, caja!.y]).toEqual([16, 6]);
  await page.keyboard.press("Enter");
  await expect(page.locator("main#contenido")).toBeFocused();
});
