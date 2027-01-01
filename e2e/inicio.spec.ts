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
  await page.evaluate(() => document.fonts.ready);
  for (const { nombre } of PESTANAS) {
    await pestana(page, nombre).click();
    for (const width of [320, 390, 768, 1000, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `${nombre} a ${width}`,
      ).toBeLessThanOrEqual(width);
      if (width === 768 || width === 1000) {
        const lineas = await page.locator("#d-l").evaluate((label) => {
          const texto = document.createRange();
          texto.selectNodeContents(label);
          return texto.getClientRects().length;
        });
        expect(lineas, `Departamento del comprador a ${width}`).toBe(1);
      }
    }
  }
});

/** Lo que ocupa cada parte visible del histograma: el texto, no su caja. */
const partesDelHistograma = (page: Page) =>
  page.locator(".in-hist").evaluate((hist) => {
    const partes = (selector: string) =>
      Array.from(hist.querySelectorAll(selector))
        .filter((n) => n.checkVisibility({ visibilityProperty: true }))
        .map((n) => {
          const texto = document.createRange();
          texto.selectNodeContents(n);
          const { left, right, top, bottom } = (
            n.matches("i") ? n : texto
          ).getBoundingClientRect();
          return {
            dice: n.textContent || "barra",
            letra: parseFloat(getComputedStyle(n).fontSize),
            columna: n.closest(".in-hist > div")!.clientWidth,
            left,
            right,
            top,
            bottom,
          };
        });
    return {
      rotulos: partes("small"),
      numeros: partes("span"),
      mediana: partes("em"),
      barras: partes("i"),
    };
  });

test("las diez semanas llevan rótulo y número, sin encimarse ni salirse de su columna", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "recorre los anchos desde 320");
  await abrir(page);
  await page.evaluate(() => document.fonts.ready);
  const revisar = async (numeros: { completo: string; corto: string }) => {
    for (const width of [320, 360, 390, 768, 1000, 1200, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const p = await partesDelHistograma(page);
      const textos = [...p.rotulos, ...p.numeros, ...p.mediana];
      expect(p.rotulos.map((r) => r.dice).join(" "), `a ${width}`).toBe(
        "0–7 8–14 15–21 22–28 29–35 36–42 43–49 50–56 57–63 64+",
      );
      expect(p.numeros.map((n) => n.dice).join(" "), `a ${width}`).toBe(
        width < 600 ? numeros.corto : numeros.completo,
      );
      expect(p.mediana, `a ${width}`).toHaveLength(1);
      expect(Math.min(...textos.map((t) => t.letra))).toBeGreaterThanOrEqual(
        10,
      );
      expect(p.barras.length).toBeGreaterThan(0);
      for (const { left, right, bottom, columna } of p.barras) {
        expect(right - left, `a ${width}`).toBeLessThanOrEqual(columna + 0.5);
        // Aunque un rótulo ocupe dos renglones, las barras nacen parejas.
        expect(bottom, `a ${width}`).toBeCloseTo(p.barras[0]!.bottom, 1);
      }
      for (const [i, a] of textos.entries()) {
        for (const b of [...textos.slice(i + 1), ...p.barras]) {
          const cruzan =
            a.left < b.right - 0.5 &&
            b.left < a.right - 0.5 &&
            a.top < b.bottom - 0.5 &&
            b.top < a.bottom - 0.5;
          expect(cruzan, `${a.dice} y ${b.dice} a ${width}`).toBe(false);
        }
      }
    }
  };
  const delFixture = "23 4 1 0 0 0 0 0 0 0";
  await revisar({ completo: delFixture, corto: delFixture });
  // En el fixture no hay miles y la mediana cae en la barra más alta: se cambian
  // el texto y la altura, con los mismos elementos que pinta Cifras.tsx.
  const miles = {
    completo: "152,431 98,118 12,345 4,810 2,045 1,190 612 310 190 330",
    corto: "152k 98k 12k 4.8k 2k 1.2k 612 310 190 330",
  };
  await page.locator(".in-hist").evaluate((hist, { completo, corto }) => {
    const columnas = Array.from(hist.children);
    columnas[0]!.classList.remove("med");
    columnas[1]!.classList.add("med");
    columnas[1]!.querySelector("b")!.prepend(hist.querySelector("em")!);
    const cortos = corto.split(" ");
    for (const [i, n] of completo.split(" ").entries()) {
      const columna = columnas[i]!;
      columna.querySelector(".largo")!.textContent = n;
      columna.querySelector(".corto")!.textContent = cortos[i]!;
      const barra =
        columna.querySelector("i") ??
        columna.firstElementChild!.appendChild(document.createElement("i"));
      const alto = Number(n.replace(",", "")) / 152_431;
      barra.style.setProperty("--v", String(alto));
    }
  }, miles);
  await revisar(miles);
});

test("con colores forzados, las barras del histograma no se pierden en el fondo", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await abrir(page);
  const barras = page.locator(".in-hist i");
  await expect(barras.first()).toBeVisible();
  const { fondo, colores } = await barras.evaluateAll((todas) => ({
    fondo: getComputedStyle(document.querySelector(".in-cifras")!)
      .backgroundColor,
    colores: todas.map((b) => getComputedStyle(b).backgroundColor),
  }));
  expect(colores.length).toBeGreaterThan(1);
  expect(colores).not.toContain(fondo);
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

for (const { cuando, demora } of [
  { cuando: "", demora: 0 },
  { cuando: ", tampoco con las fuentes 600 ms tarde", demora: 600 },
]) {
  test(`ni la gráfica ni las cifras mueven la página al llegar${cuando}`, async ({
    page,
  }) => {
    if (demora > 0) {
      await page.route(/\.woff2/, async (ruta) => {
        await new Promise((listo) => setTimeout(listo, demora));
        await ruta.continue();
      });
    }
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
    // El salto de las fuentes llega con ellas; dos cuadros para que se registre.
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((listo) =>
        requestAnimationFrame(() => requestAnimationFrame(listo)),
      );
    });
    const cargadas = await page.evaluate(() => {
      const familias: string[] = [];
      document.fonts.forEach((f) => {
        if (f.status === "loaded") familias.push(f.family.replace(/"/g, ""));
      });
      return familias;
    });
    expect(cargadas).toEqual(
      expect.arrayContaining(["Archivo", "Atkinson Hyperlegible Next"]),
    );
    // «Bueno» en Core Web Vitals es menos de 0.1.
    expect(
      await page.evaluate(
        () => (window as unknown as { saltos: number }).saltos,
      ),
    ).toBeLessThan(0.05);
  });
}

test("los respaldos con Arial ocupan lo mismo que las fuentes", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "no depende del ancho");
  await abrir(page);
  const razones = await page.evaluate(async () => {
    const textos = (selector: string) =>
      Array.from(document.querySelectorAll(selector), (n) => n.textContent)
        .join(" ")
        .replace(/\s+/g, " ");
    const caja = document.createElement("span");
    caja.style.cssText = "position:absolute;white-space:nowrap";
    document.querySelector(".rg")!.append(caja);
    const caras: FontFace[] = [];
    document.fonts.forEach((cara) => caras.push(cara));
    const salida: { cara: string; razon: number }[] = [];
    for (const [fuente, respaldo, texto] of [
      ["Atkinson Hyperlegible Next", "Atkinson-Arial", textos("main p")],
      ["Archivo", "Archivo-Arial", textos("main :is(h1, h2, h3)")],
    ] as const) {
      caja.textContent = texto;
      for (const { family, weight, stretch } of caras) {
        if (family !== respaldo) continue;
        const ancho = async (familia: string) => {
          caja.style.font = `${weight} 16px "${familia}", monospace`;
          caja.style.fontStretch = stretch;
          // Medir pide la fuente; lista, se mide otra vez.
          caja.getBoundingClientRect();
          await document.fonts.ready;
          return caja.getBoundingClientRect().width;
        };
        salida.push({
          cara: `${respaldo} ${weight} ${stretch}`,
          razon: (await ancho(respaldo)) / (await ancho(fuente)),
        });
      }
    }
    return salida;
  });
  expect(razones).toHaveLength(9);
  for (const { cara, razon } of razones) {
    expect(Math.abs(razon - 1), `${cara}: ${razon}`).toBeLessThan(0.02);
  }
});

test("un carácter que la fuente no trae no cambia por los respaldos", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "no depende del ancho");
  await abrir(page);
  const distintos = await page.evaluate(async () => {
    const caja = document.createElement("span");
    caja.style.cssText = "position:absolute;white-space:pre;font-size:100px";
    document.querySelector(".rg")!.append(caja);
    const cambian: string[] = [];
    for (const [fuente, respaldo] of [
      ["Atkinson Hyperlegible Next", "Atkinson-Arial"],
      ["Archivo", "Archivo-Arial"],
    ] as const) {
      for (let codigo = 0x20; codigo <= 0xff; codigo += 1) {
        caja.textContent = String.fromCharCode(codigo);
        const ancho = async (familias: string) => {
          caja.style.fontFamily = `${familias}, monospace`;
          caja.getBoundingClientRect();
          await document.fonts.ready;
          return caja.getBoundingClientRect().width;
        };
        if (
          (await ancho(`"${fuente}"`)) !==
          (await ancho(`"${fuente}", ${respaldo}`))
        )
          cambian.push(`${fuente} U+${codigo.toString(16)}`);
      }
    }
    return cambian;
  });
  expect(distintos).toEqual([]);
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
  await page
    .getByRole("combobox", { name: "Departamento del comprador" })
    .click();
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
