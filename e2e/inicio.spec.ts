import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { esperarHidratacion } from "./hidratacion";

const PESTANAS = [
  { id: "proveedores", nombre: "Proveedores" },
  { id: "analistas", nombre: "Analistas y periodistas" },
  { id: "mcp", nombre: "Asistentes de IA" },
];

const pestana = (page: Page, nombre: string) =>
  page.getByRole("tab", { name: nombre, exact: true });

/** Inicio con las pestañas listas y todas las gráficas a la vista dibujadas. */
async function abrir(page: Page, hash = "") {
  const respuesta = await page.goto(`/${hash}`);
  expect(respuesta?.status()).toBe(200);
  await expect(pestana(page, "Proveedores")).toBeVisible();
  await expect(page.locator(".in-ej svg").first()).toBeVisible();
}

test("Inicio: axe, 44 px y captura con cada pestaña abierta", async ({
  page,
}, info) => {
  await abrir(page);
  await expect(page.locator("h1")).toHaveText(
    "Encuentra dónde venderle al Estado y cuánto se adjudica.",
  );
  await expect(page.locator(".in-hoy")).toHaveText(
    /^\d+ concursos abiertos hoy$/,
  );
  await page.evaluate(() => document.fonts.ready);
  for (const { id, nombre } of PESTANAS) {
    await pestana(page, nombre).click();
    await expect(page.locator(`#${id}`)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
    const chicos = await page
      .locator("main :is(a, button, input:not([type=hidden]))")
      .evaluateAll((nodos) =>
        nodos
          .filter((n) => (n as HTMLElement).offsetParent !== null)
          .filter((n) => n.getBoundingClientRect().height < 43.9)
          .map((n) => n.outerHTML.slice(0, 120)),
      );
    expect(chicos).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `e2e/resultados/capturas/inicio-${id}-${info.project.name}.png`,
      fullPage: true,
      style: "nextjs-portal { display: none }",
    });
  }
});

test("Inicio: sin desplazamiento horizontal en ningún ancho", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "recorre los cinco anchos");
  await abrir(page);
  for (const { nombre } of PESTANAS) {
    await pestana(page, nombre).click();
    for (const width of [320, 390, 768, 1000, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `${nombre} a ${width}`,
      ).toBeLessThanOrEqual(width);
    }
  }
});

test("ninguna barra del histograma es más ancha que su columna ni se enciman los rótulos", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "se mide en los anchos de celular");
  await abrir(page);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const columnas = await page.locator(".in-hist > div").evaluateAll((divs) =>
      divs.map((div) => ({
        columna: div.getBoundingClientRect().width,
        barra: div.querySelector("i")?.getBoundingClientRect().width ?? 0,
      })),
    );
    expect(columnas).toHaveLength(10);
    expect(Math.max(...columnas.map((c) => c.barra))).toBeGreaterThan(0);
    for (const { columna, barra } of columnas) {
      expect(barra, `a ${width}`).toBeLessThanOrEqual(columna + 0.5);
    }
    const rotulos = await page
      .locator(".in-hist small:visible")
      .evaluateAll((nodos) =>
        nodos.map((n) => {
          const { left, right } = n.getBoundingClientRect();
          return { left, right };
        }),
      );
    for (const [i, { left }] of rotulos.entries()) {
      expect(left, `rótulo ${i} a ${width}`).toBeGreaterThan(
        rotulos[i - 1]?.right ?? 0,
      );
    }
  }
});

test("la banda dice lo mismo que Análisis sin filtros", async ({ page }) => {
  await abrir(page);
  const banda = await page.locator(".in-stats dd").allInnerTexts();
  const medianas = await page.locator(".in-meds dd").allInnerTexts();
  const grupos = await page
    .locator("#analistas .in-grupos b")
    .allTextContents();
  await page.goto("/analisis?pestana=procesos");
  await expect(page.locator(".sk-carga")).toHaveCount(0);
  await expect(page.getByText("Cargando…")).toHaveCount(0);
  const analisis = (await page.locator("main").innerText()).replace(
    /\s+/g,
    " ",
  );
  for (const cifra of [...banda.slice(1), ...medianas, ...grupos]) {
    // Análisis pone la unidad en el rótulo: «Ofertas, mediana 1».
    expect(analisis).toContain(cifra.replace(/ ofertas?$/, ""));
  }
});

test("ni la gráfica ni las cifras mueven la página al llegar", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { saltos: number };
    w.saltos = 0;
    new PerformanceObserver((lista) => {
      for (const e of lista.getEntries()) {
        w.saltos += (e as unknown as { value: number }).value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await abrir(page);
  // «Bueno» en Core Web Vitals es menos de 0.1.
  expect(
    await page.evaluate(() => (window as unknown as { saltos: number }).saltos),
  ).toBeLessThan(0.05);
});

test("a 360 px las flechas dejan la pestaña activa completa en la fila", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "mide el desborde de las pestañas");
  await page.setViewportSize({ width: 360, height: 900 });
  await abrir(page);
  const fila = page.getByRole("tablist", { name: "Formas de usar Radar" });
  await pestana(page, "Proveedores").focus();
  const y = await page.evaluate(() => scrollY);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const activa = pestana(page, "Asistentes de IA");
  await expect(activa).toHaveAttribute("aria-selected", "true");
  await expect(activa).toBeFocused();
  const caja = (await fila.boundingBox())!;
  const tab = (await activa.boundingBox())!;
  expect(tab.x).toBeGreaterThanOrEqual(caja.x - 0.5);
  expect(tab.x + tab.width).toBeLessThanOrEqual(caja.x + caja.width + 0.5);
  expect(await page.evaluate(() => scrollY)).toBe(y);
});

test("/#mcp abre la pestaña de asistentes, también desde Inicio", async ({
  page,
}) => {
  const irAMcp = async () => {
    const cabeza = page.getByRole("banner");
    if (page.viewportSize()!.width < 900) {
      await cabeza.locator("summary").click();
    }
    await cabeza.getByRole("link", { name: "MCP", exact: true }).click();
    await expect(page).toHaveURL(/\/#mcp$/);
    await expect(pestana(page, "Asistentes de IA")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(pestana(page, "Asistentes de IA")).toBeInViewport();
  };
  await abrir(page);
  await irAMcp();
  // Otra vez, con la URL ya en #mcp y la vista arriba.
  await page.evaluate(() => window.scrollTo(0, 0));
  await irAMcp();
  await page.goto("/privacidad");
  await irAMcp();
});

test("copiar deja el comando en el portapapeles", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await abrir(page, "#mcp");
  await page.getByRole("button", { name: /^Copiar/ }).click();
  await expect(page.getByRole("button", { name: /^Copiado/ })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "claude mcp add radar-guatecompras -- npx -y radar-guatecompras-mcp",
  );
});

test("la tarjeta lleva al concurso del ejemplo", async ({ page }) => {
  await abrir(page);
  await page.getByRole("link", { name: "Ver el concurso" }).click();
  await expect(page).toHaveURL(/\/oportunidades\/32146396$/);
});

test("la búsqueda de Inicio lleva a la bandeja con lo que vendes", async ({
  page,
}) => {
  await page.goto("/");
  await esperarHidratacion(page, "#d");
  await page.getByLabel("Producto o servicio").fill("mejoramiento");
  await page.getByRole("combobox", { name: "Dónde entregas" }).click();
  await page.getByRole("option", { name: "Escuintla" }).click();
  await page.getByRole("button", { name: "Buscar concursos" }).click();
  await expect(page).toHaveURL(
    /\/oportunidades\?q=mejoramiento&departamento=Escuintla$/,
  );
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

  test("se ven las tres formas de usar Radar, sin lugares vacíos", async ({
    page,
  }) => {
    await page.goto("/");
    for (const { id } of PESTANAS) {
      await expect(page.locator(`#${id} h3`)).toBeVisible();
    }
    await expect(page.locator(".in-espera:visible")).toHaveCount(0);
  });
});

test("«Ver los N concursos abiertos» lleva a la bandeja", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("link", { name: /^Ver los \d+ concursos abiertos$/ })
    .click();
  await expect(page).toHaveURL(/\/oportunidades$/);
});

test("las sugerencias buscan en la bandeja", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "papelería", exact: true }).click();
  await expect(page).toHaveURL(/\/oportunidades\?q=papeler%C3%ADa$/);
});

test("Inicio enlaza a cada agrupación de Análisis", async ({ page }) => {
  await abrir(page, "#analistas");
  await expect(
    page.getByRole("link", { name: "Ir a Análisis" }),
  ).toHaveAttribute("href", "/analisis");
  await page.getByRole("link", { name: /^Por proveedor/ }).click();
  await expect(page).toHaveURL(/\/analisis\?pestana=proveedor$/);
});

const FRASES = "equipo de cómputo, bolsas para basura";

test("Inicio lleva a crear la alerta con lo escrito", async ({ page }) => {
  await page.goto("/");
  const enlace = page.getByRole("link", { name: /^Recibe por correo/ });
  await esperarHidratacion(page, ".in-avisame a");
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
