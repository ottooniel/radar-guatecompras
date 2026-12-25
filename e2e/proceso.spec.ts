import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * Adjudicado, 5 ofertas; código IGSS 10578; 3 adjudicaciones; desierto y sin
 * ofertas; «mismo día»; vigente; en evaluación, con el rango más largo.
 */
const PROCESOS = [
  ["adjudicado", "29921414"],
  ["igss", "32132468"],
  ["lotes", "32555628"],
  ["sin-ofertas", "32390556"],
  ["mismo-dia", "31089879"],
  ["vigente", "28873629"],
  ["rango", "31875637"],
] as const;

for (const [nombre, nog] of PROCESOS) {
  test(`proceso ${nombre}: sin desplazamiento horizontal y axe`, async ({
    page,
  }, info) => {
    await page.goto(`/analisis/proceso/${nog}`);
    await expect(page.locator("h1")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const { scroll, cliente } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      cliente: document.documentElement.clientWidth,
    }));
    expect(scroll).toBeLessThanOrEqual(cliente);
    // La tabla de ofertas cabe sin scroll propio.
    for (const tabla of await page.locator("table").all()) {
      const ancho = await tabla.evaluate((el) => ({
        tabla: el.scrollWidth,
        caja: el.parentElement?.clientWidth ?? 0,
      }));
      expect(ancho.tabla).toBeLessThanOrEqual(ancho.caja);
    }
    const { violations } = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      .analyze();
    expect(violations).toEqual([]);
    await page.screenshot({
      path: `e2e/resultados/capturas/proceso-${nombre}-${info.project.name}.png`,
      fullPage: true,
      style: "nextjs-portal { display: none }",
    });
  });
}

/** Cada cifra dentro de su columna y ninguna caja sobre otra. */
async function cifrasEnSuColumna(page: Page, donde: string): Promise<void> {
  const cifras = await page.locator(".kpi").evaluateAll((kpis) =>
    kpis.map((kpi) => {
      const texto = document.createRange();
      texto.selectNodeContents(kpi);
      const caja = (r: DOMRect) => [r.left, r.right, r.top, r.bottom] as const;
      return {
        scroll: kpi.scrollWidth,
        ancho: kpi.clientWidth,
        columna: caja(kpi.getBoundingClientRect()),
        texto: caja(texto.getBoundingClientRect()),
        // Un monto partido en dos líneas daría más de un rectángulo.
        montos: Array.from(
          kpi.querySelectorAll(".junto"),
          (m) => m.getClientRects().length,
        ),
      };
    }),
  );
  expect(cifras, donde).toHaveLength(4);
  for (const [i, a] of cifras.entries()) {
    expect(a.scroll, `${donde}, cifra ${i}`).toBeLessThanOrEqual(a.ancho);
    expect(a.texto[0], donde).toBeGreaterThanOrEqual(a.columna[0] - 0.5);
    expect(a.texto[1], donde).toBeLessThanOrEqual(a.columna[1] + 0.5);
    expect(a.montos.every((n) => n === 1)).toBe(true);
    for (const b of cifras.slice(i + 1)) {
      const cruzan =
        a.texto[0] < b.texto[1] &&
        b.texto[0] < a.texto[1] &&
        a.texto[2] < b.texto[3] &&
        b.texto[2] < a.texto[3];
      expect(cruzan, `${donde}: cifras encimadas`).toBe(false);
    }
  }
}

test("cifras: el rango cabe en su columna en los cinco anchos", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "recorre los anchos desde 390");
  await page.goto("/analisis/proceso/31875637");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  const rango = page.locator(".kpi").nth(2).locator(".t-fig");
  await expect(rango).toHaveText("Q866,250 a Q877,500");
  const lineas = () =>
    rango
      .locator(".junto")
      .evaluateAll(
        (m) => new Set(m.map((x) => x.getBoundingClientRect().top)).size,
      );
  for (const ancho of [320, 390, 768, 1000, 1440]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await cifrasEnSuColumna(page, `a ${ancho}`);
    expect(await lineas(), `una línea a ${ancho}`).toBe(1);
  }
  // El fixture no trae ofertas de millones: se cambia el texto, con los mismos
  // elementos y el mismo --n que pinta Cifra (ProcesoAnalisis.tsx).
  await rango.evaluate((el) => {
    const montos = ["Q123,456,789 a", "Q987,654,321"];
    el.querySelectorAll(".junto").forEach((m, i) => {
      m.textContent = montos[i] ?? "";
    });
    (el as HTMLElement).style.setProperty(
      "--n",
      String(montos.join(" ").length),
    );
  });
  for (const ancho of [320, 360, 390, 768, 1000, 1440]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await cifrasEnSuColumna(page, `millones a ${ancho}`);
    const { scroll, cliente } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      cliente: document.documentElement.clientWidth,
    }));
    expect(scroll).toBeLessThanOrEqual(cliente);
  }
});

test("sin desplazamiento horizontal a 320, 768 y 1000", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "recorre los anchos desde 390");
  for (const [nombre, nog] of PROCESOS) {
    await page.goto(`/analisis/proceso/${nog}`);
    await expect(page.locator("h1")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const ancho of [320, 768, 1000]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await cifrasEnSuColumna(page, `${nombre} a ${ancho}`);
      const scroll = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(scroll, `${nombre} a ${ancho}`).toBeLessThanOrEqual(ancho);
    }
  }
});

test("vuelve al análisis con los filtros con que llegó", async ({ page }) => {
  const volver = page.getByRole("link", { name: "Volver a tu búsqueda" });
  await page.goto("/analisis/proceso/29921414?rubro=salud&modalidad=cd");
  await expect(volver).toHaveAttribute(
    "href",
    "/analisis?rubro=salud&modalidad=cd",
  );
  await page.goto("/analisis/proceso/29921414");
  await expect(page.locator("h1")).toBeVisible();
  await expect(volver).toHaveCount(0);
  await expect(
    page
      .getByRole("navigation", { name: "Ruta de navegación" })
      .getByRole("link", { name: "Análisis" }),
  ).toHaveAttribute("href", "/analisis");
});

// El maíz queda para el límite de Q90,000: aquí el borde es neutro.
test("compras cercanas: borde neutro, sin barra lateral", async ({ page }) => {
  await page.goto("/analisis/proceso/29921414");
  const caja = page.getByRole("region", { name: "Compras cercanas" });
  await expect(caja).toHaveCSS("border", "1px solid rgb(226, 228, 224)");
  await expect(caja).toHaveCSS("border-radius", "12px");
});

test("NOG inexistente: no encontrado", async ({ page }) => {
  const respuesta = await page.goto("/analisis/proceso/1");
  expect(respuesta?.status()).toBe(404);
});

// 32857012: el título real más largo de los adjudicados (312 caracteres).
test("un título largo se corta a 3 líneas y se abre", async ({ page }) => {
  await page.goto("/analisis/proceso/32857012");
  const titulo = page.locator("h1");
  const abrir = page.getByRole("button", { name: "Ver título completo" });
  await expect(abrir).toBeVisible();
  const lineas = () =>
    titulo.evaluate(
      (h) =>
        h.getBoundingClientRect().height /
        parseFloat(getComputedStyle(h).lineHeight),
    );
  expect(Math.round(await lineas())).toBe(3);
  await abrir.click();
  expect(await lineas()).toBeGreaterThan(3);
  await expect(page.getByRole("button", { name: "Ver menos" })).toBeFocused();
});
