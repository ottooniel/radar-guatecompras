import { crearCliente } from "../packages/etl/src/postgres";
import { escuchar, seOye } from "./avisos";
import { urlBase } from "./entorno";
import { esperarHidratacion } from "./hidratacion";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

async function sinDesplazamiento(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const { scroll, cliente } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(cliente);
}

/** Las pestañas son enlaces de navegación (aria-current), no role="tab". */
const pestanas = (page: Page) =>
  page
    .getByRole("navigation", { name: "Agrupar resultados" })
    .getByRole("link");

const IGSS =
  "/analisis?entidad=2342855&modalidad=Compra+Directa+con+Oferta+Electr%C3%B3nica+%28Art.+43+LCE+Inciso+b%29&rubro=Salud+e+insumos+hospitalarios";

for (const [nombre, ruta] of [
  ["sin-filtros", "/analisis?pestana=procesos"],
  ["igss", IGSS],
  ["unidad", "/analisis?pestana=unidad"],
  ["pocos", "/analisis?unidad=281-2"],
  ["sin-resultados", "/analisis?desde=2025-01&hasta=2025-03"],
  ["sin-dias", "/analisis?unidad=148-1"],
  ["cercanas", "/analisis?pestana=cercanas"],
  ["cercanas-7", "/analisis?pestana=cercanas&ventana=7"],
  ["cercanas-vacio", "/analisis?pestana=cercanas&unidad=312-2"],
] as const) {
  test(`explorar ${nombre}: sin desplazamiento horizontal`, async ({
    page,
  }, info) => {
    await page.goto(ruta);
    await expect(page.locator("h1")).toHaveText("Análisis de compras públicas");
    await sinDesplazamiento(page);
    await page.screenshot({
      path: `e2e/resultados/capturas/explorar-${nombre}-${info.project.name}.png`,
      fullPage: true,
      style: "nextjs-portal { display: none }",
    });
  });
}

for (const [nombre, ruta] of [
  ["procesos", "/analisis?pestana=procesos"],
  ["cercanas", "/analisis?pestana=cercanas"],
] as const) {
  test(`${nombre}: tarjetas a 768 y 1000, tabla a 1440, nada fuera de vista`, async ({
    page,
  }) => {
    await page.goto(ruta);
    const ancho = page.viewportSize()!.width;
    const encabezado = page.locator("#panel-analisis thead");
    if (ancho >= 1440) {
      await expect(encabezado).toBeVisible();
      expect((await encabezado.boundingBox())!.height).toBeGreaterThan(40);
    } else if (nombre === "procesos") {
      // Fuera de la vista, pero las columnas siguen para el lector.
      await expect
        .poll(async () => (await encabezado.boundingBox())?.height)
        .toBeLessThanOrEqual(1);
      await expect(page.getByRole("columnheader")).toHaveCount(7);
    } else {
      await expect(encabezado).toBeHidden();
    }
    // Ninguna celda (el monto incluido) pasa del borde del panel.
    const fuera = await page.evaluate(() => {
      const panel = document.querySelector("#panel-analisis")!;
      const borde = panel.getBoundingClientRect().right;
      return Array.from(panel.querySelectorAll("td"))
        .map((td) => td.getBoundingClientRect())
        .filter((c) => c.width > 0 && c.right > borde + 1).length;
    });
    expect(fuera).toBe(0);
  });
}

test("las cinco pestañas muestran su conteo", async ({ page }) => {
  await page.goto("/analisis?pestana=procesos");
  await expect(pestanas(page)).toHaveCount(5);
  for (const pestana of await pestanas(page).all()) {
    await expect(pestana).toBeVisible();
    // Entera a lo ancho, sin scroll de la barra.
    const caja = await pestana.boundingBox();
    expect(caja!.x).toBeGreaterThanOrEqual(0);
    expect(caja!.x + caja!.width).toBeLessThanOrEqual(
      page.viewportSize()!.width,
    );
    await expect(pestana.locator(".n")).toBeVisible();
    await expect(pestana.locator(".n")).toHaveText(/^\s\d[\d,]*$/);
  }
});

test("las pestañas son navegación: Tab las recorre y Enter navega", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos");
  await esperarHidratacion(page, ".tabs");
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByRole("tabpanel")).toHaveCount(0);
  const actual = pestanas(page).and(page.locator('[aria-current="page"]'));
  await expect(actual).toHaveCount(1);
  await expect(actual).toContainText("Procesos");
  await actual.focus();
  // Las flechas ya no navegan.
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/pestana=procesos$/);
  await page.keyboard.press("Tab");
  await expect(pestanas(page).nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/pestana=unidad/);
  await expect(actual).toContainText("Unidad");
  await expect(actual).toHaveCSS("font-weight", "600");
});

/**
 * Lo que recibe un lector de cada pestaña: los textos sueltos (hojas) del árbol
 * de accesibilidad de Chromium, juntos. NVDA los une sin espacio, así que la
 * separación tiene que venir dentro de uno de ellos.
 */
async function textosSueltos(page: Page, navegacion: string) {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  const porId = new Map(nodes.map((n) => [n.nodeId, n]));
  const hojas = (id: string): string => {
    const nodo = porId.get(id);
    return nodo?.role?.value === "StaticText"
      ? String(nodo.name?.value)
      : (nodo?.childIds ?? []).map(hojas).join("");
  };
  const nav = nodes.find(
    (n) => n.role?.value === "navigation" && n.name?.value === navegacion,
  );
  return nodes
    .filter((n) => n.role?.value === "link" && n.parentId === nav?.nodeId)
    .map((n) => hojas(n.nodeId).replace(/\u00a0/g, " "));
}

test("el lector recibe el nombre y el número separados", async ({ page }) => {
  // Desde el HTML del servidor: NVDA arma su copia antes de hidratar y no
  // siempre se entera de lo que cambia después.
  for (const [ruta, cuantos] of [
    ["/analisis?pestana=procesos", 5],
    // «Guardados» no lleva número: vive en el navegador.
    ["/oportunidades", 2],
  ] as const) {
    const html = await (await page.request.get(ruta)).text();
    const numeros = [
      ...html.matchAll(/<a class="tab".*?<span class="n">([^<]*)<\/span>/g),
    ].map((m) => m[1]);
    expect(numeros).toHaveLength(cuantos);
    for (const numero of numeros) {
      expect(numero).toMatch(/^\s\d[\d,]*$/);
    }
  }

  await page.goto("/analisis?pestana=procesos");
  await esperarHidratacion(page, ".tabs");
  const nombres =
    page.viewportSize()!.width >= 620
      ? [
          "Procesos 28",
          "Por unidad 18",
          "Por proveedor 20",
          "Por producto (código IGSS) 1",
          "Compras cercanas 3",
        ]
      : [
          "Procesos 28",
          "Unidad 18",
          "Proveedor 20",
          "Producto 1",
          "Cercanas 3",
        ];
  expect(await textosSueltos(page, "Agrupar resultados")).toEqual(nombres);
  for (const [i, nombre] of nombres.entries()) {
    await expect(pestanas(page).nth(i)).toHaveAccessibleName(nombre);
  }
  await page.goto("/oportunidades");
  await expect
    .poll(() => textosSueltos(page, "Qué concursos ver"))
    .toEqual(["Abiertos 31", "Nuevos 4", "Guardados 0"]);
});

/** Marca la región del aviso para saber si el mismo nodo sigue en la página. */
async function marcarAviso(page: Page) {
  await esperarHidratacion(page, ".tabs");
  const aviso = page.locator(".exp > .sr[role=status]");
  await expect(aviso).toHaveCount(1);
  // En la carga no dice nada.
  await expect(aviso).toBeEmpty();
  await aviso.evaluate((nodo) => nodo.setAttribute("data-marca", "1"));
  return page.locator(".exp > .sr[role=status][data-marca]");
}

test("al cambiar de pestaña o de ventana avisa qué se muestra y cuántos hay", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos");
  const aviso = await marcarAviso(page);
  // Con el servidor lento tampoco se cambia el nodo por el del esqueleto.
  await page.route(/\/analisis\?.*_rsc=/, async (ruta) => {
    await new Promise((listo) => setTimeout(listo, 600));
    await ruta.continue();
  });
  for (const [i, texto] of [
    [1, "Por unidad: 18 unidades"],
    [2, "Por proveedor: 20 proveedores"],
    [3, "Por producto: 1 producto"],
    [4, "Compras cercanas: 3 grupos"],
    [0, "Procesos: 28 procesos"],
    [4, "Compras cercanas: 3 grupos"],
  ] as const) {
    await pestanas(page).nth(i).focus();
    await page.keyboard.press("Enter");
    await expect(aviso).toHaveText(texto);
    await expect(pestanas(page).nth(i)).toBeFocused();
  }
  // Los mismos 3 grupos: el texto cambia igual, o no se anunciaría.
  const siete = page.getByRole("link", { name: /^Hasta 7 días/ });
  await siete.press("Enter");
  await expect(aviso).toHaveText(
    "Compras cercanas, hasta 7 días entre una y otra: 3 grupos",
  );
  await expect(siete).toBeFocused();
  await page.getByRole("link", { name: "Mismo día" }).press("Enter");
  await expect(aviso).toHaveText("Compras cercanas: 3 grupos");
});

test("al cambiar un filtro no queda el aviso de la pestaña: se oye solo el resultado", async ({
  page,
}) => {
  await page.goto("/analisis?unidad=312-2");
  const aviso = await marcarAviso(page);
  await escuchar(page);
  await seOye(
    page,
    () => pestanas(page).nth(4).click(),
    "Compras cercanas: ningún grupo",
  );
  await seOye(
    page,
    () => page.getByRole("link", { name: "Quitar filtro Unidad" }).click(),
    "Hay 3 grupos de compras cercanas.",
  );
  await expect(pestanas(page).nth(4).locator(".n")).toHaveText("3");
  await expect(aviso).toHaveText("Hay 3 grupos de compras cercanas.");
  // Filtros que además cambian de vista: habla el filtro, no la pestaña.
  await page.goto("/analisis?entidad=2342855&pestana=unidad");
  const otro = await marcarAviso(page);
  await escuchar(page);
  await seOye(
    page,
    () => page.getByRole("button", { name: /8–14 días/ }).click(),
    "La tabla muestra solo procesos con 8 a 14 días: 1 proceso.",
  );
  await seOye(
    page,
    () => pestanas(page).nth(2).click(),
    "Por proveedor: 5 proveedores",
  );
  await page.getByLabel("Qué buscas").fill("zzzz no existe");
  await seOye(
    page,
    () => page.getByRole("button", { name: "Analizar" }).click(),
    "No encontramos procesos con estos filtros. Quita un filtro o usa una palabra más general.",
  );
  await expect(otro).toHaveText(/^No encontramos procesos/);
});

// ─── Avisos y foco al filtrar (#126) ────────────────────────────────────────

test.describe("cada filtro se anuncia una vez y no pierde el foco", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "1440", "no depende del ancho");
  });

  const masFiltro = (page: Page) =>
    page.getByRole("button", { name: "Filtro", exact: true });
  const enlace = (page: Page, name: string | RegExp) =>
    page.getByRole("main").getByRole("link", { name });
  const campo = (page: Page) => page.getByLabel("Qué buscas");
  const barra = (page: Page) => page.getByRole("button", { name: /8–14 días/ });
  const buscar = async (page: Page, texto: string) => {
    await campo(page).fill(texto);
    await campo(page).press("Enter");
  };
  const sinFoco = (page: Page) =>
    page.evaluate(() => document.activeElement === document.body);
  const abrir = async (page: Page, ruta: string) => {
    await page.goto(ruta);
    await esperarHidratacion(page, ".caja-q");
    await escuchar(page);
  };

  test("tabla, «+ Filtro», fichas, búsqueda y barra de días", async ({
    page,
  }) => {
    await abrir(page, "/analisis?pestana=unidad");
    await seOye(
      page,
      () => page.locator("#panel-analisis tbody a").first().press("Enter"),
      "Hay 6 procesos.",
    );
    await expect(masFiltro(page)).toBeFocused();
    // Quedan los mismos 6: se dice otra vez.
    await masFiltro(page).press("Enter");
    await page.getByLabel("Filtrar por").click();
    await page.getByRole("option", { name: "Publicado desde (mes)" }).click();
    await page.getByLabel("Valor").click();
    await page.getByRole("option", { name: "nov 2026" }).click();
    await seOye(
      page,
      () => page.getByRole("button", { name: "Agregar" }).press("Enter"),
      "Hay 6 procesos.",
    );
    await expect(page.getByLabel("Filtrar por")).toBeFocused();
    await seOye(
      page,
      () => enlace(page, "Quitar filtro Periodo").press("Enter"),
      "Hay 6 procesos.",
    );
    await expect(masFiltro(page)).toBeFocused();
    await seOye(
      page,
      () => enlace(page, "Quitar filtro Unidad").press("Enter"),
      "Hay 28 procesos.",
    );
    await expect(masFiltro(page)).toBeFocused();

    await seOye(page, () => buscar(page, "adquisicion"), "Hay 9 procesos.");
    await expect(campo(page)).toBeFocused();
    const conRango =
      "La tabla muestra solo procesos con 8 a 14 días: ningún proceso.";
    await seOye(page, () => barra(page).press("Enter"), conRango);
    await expect(barra(page)).toBeFocused();
    await seOye(page, () => barra(page).press("Enter"), "Hay 9 procesos.");
    await expect(barra(page)).toBeFocused();
    await seOye(page, () => barra(page).press("Enter"), conRango);
    const quitarDias = enlace(page, "Quitar este filtro");
    await quitarDias.focus();
    const alto = await page.evaluate(() => window.scrollY);
    await seOye(page, () => quitarDias.press("Enter"), "Hay 9 procesos.");
    await expect(barra(page)).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(alto);
    await campo(page).fill("");
    const analizar = page.getByRole("button", { name: "Analizar" });
    await seOye(page, () => analizar.press("Enter"), "Hay 28 procesos.");
    await expect(analizar).toBeFocused();
  });

  const POCOS =
    "con estos filtros. Mostramos cada uno; la mediana aparece desde 5.";
  const quitar = (nombre: string) => (page: Page) =>
    enlace(page, nombre).press("Enter");
  for (const [caso, ruta, accion, textos, foco] of [
    [
      "palabras comunes",
      "/analisis?pestana=procesos",
      (page) => buscar(page, "de la"),
      [
        "«de la» son palabras comunes que no se pueden buscar. Escribe un producto o servicio, por ejemplo «medicamentos».",
      ],
      campo,
    ],
    [
      "nada, con una sugerencia",
      "/analisis?pestana=procesos",
      (page) => buscar(page, "guantes jeringas"),
      [
        "No encontramos procesos con estos filtros. Quita un filtro o usa una palabra más general.",
        "Prueba con «jeringas».",
      ],
      campo,
    ],
    [
      "la sugerencia",
      "/analisis?q=guantes+jeringas",
      quitar("Prueba con «jeringas»"),
      [`Solo hay 1 proceso ${POCOS}`],
      masFiltro,
    ],
    [
      "«Quitar periodo»",
      "/analisis?q=jeringas&desde=2026-10&hasta=2026-10",
      quitar("Quitar periodo"),
      [`Solo hay 1 proceso ${POCOS}`],
      masFiltro,
    ],
    [
      "sin días de evaluación",
      "/analisis?unidad=148-1&desde=2026-11",
      quitar("Quitar filtro Periodo"),
      [
        "Hay 1 proceso adjudicado con estos filtros, sin días de evaluación. Las cifras y tablas de esta página no lo cuentan. Descarga el CSV para verlo.",
      ],
      masFiltro,
    ],
    [
      "periodo de antes de los datos",
      "/analisis?unidad=52-154&desde=2026-01",
      quitar("Quitar filtro Unidad"),
      [
        "Hay 28 procesos.",
        "Radar guarda los últimos 1 mes, desde nov 2026. Para antes, descarga los archivos del OCDS de Guatecompras.",
      ],
      masFiltro,
    ],
    [
      "un grupo de compras cercanas",
      "/analisis?unidad=281-2&desde=2026-11&pestana=cercanas",
      quitar("Quitar filtro Periodo"),
      ["Hay 1 grupo de compras cercanas.", `Solo hay 3 procesos ${POCOS}`],
      masFiltro,
    ],
    [
      "ninguna compra cercana",
      "/analisis?unidad=312-2&desde=2026-11&pestana=cercanas",
      quitar("Quitar filtro Periodo"),
      [
        "Con estos filtros no hay compras cercanas que sumen más de Q90,000.",
        `Solo hay 2 procesos ${POCOS}`,
      ],
      masFiltro,
    ],
  ] as [
    string,
    string,
    (page: Page) => Promise<void>,
    string[],
    (page: Page) => Locator,
  ][]) {
    test(`caso especial: ${caso}`, async ({ page }) => {
      await abrir(page, ruta);
      await seOye(page, () => accion(page), textos.join(" "));
      await expect(foco(page)).toBeFocused();
    });
  }

  test("desde el tablero: el resultado se anuncia y el foco sigue en su control", async ({
    page,
  }) => {
    const resultado = "Hay 9 procesos.";
    await abrir(page, "/analisis");
    await seOye(page, () => buscar(page, "adquisicion"), resultado);
    await expect(campo(page)).toBeFocused();
    await expect(campo(page)).toHaveValue("adquisicion");

    // Volver a una búsqueda ya hecha no habla ni mueve el foco.
    await page.goBack();
    await expect(enlace(page, "Ver todos los procesos")).toBeVisible();
    await page.goForward();
    await expect(page.locator(".kpis")).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.locator(".exp > .sr[role=status]")).toBeEmpty();
    expect(await sinFoco(page)).toBe(true);

    await abrir(page, "/analisis");
    await campo(page).fill("adquisicion");
    const analizar = page.getByRole("button", { name: "Analizar" });
    await seOye(page, () => analizar.press("Enter"), resultado);
    await expect(analizar).toBeFocused();
  });

  test("no mueve el foco si la persona ya está en otro lado ni con Atrás", async ({
    page,
  }) => {
    await abrir(page, "/analisis?unidad=52-154&desde=2026-11");
    let llega = () => {};
    const respuesta = new Promise<void>((listo) => {
      llega = listo;
    });
    await page.route(/_rsc=/, async (ruta) => {
      await respuesta;
      await ruta.continue();
    });
    // Se va a otro control mientras carga.
    await enlace(page, "Quitar filtro Periodo").press("Enter");
    await expect(page.locator("#resultados")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await campo(page).focus();
    llega();
    await expect(enlace(page, "Quitar filtro Periodo")).toHaveCount(0);
    await expect(campo(page)).toBeFocused();
    await page.unroute(/_rsc=/);
    // Un clic en blanco también es irse.
    await enlace(page, "Quitar filtro Unidad").click();
    await page.locator("h1").click();
    await expect(enlace(page, "Quitar filtro Unidad")).toHaveCount(0);
    await page.waitForTimeout(300);
    await expect(masFiltro(page)).not.toBeFocused();
    // Con Atrás, la ficha enfocada desaparece sin que nadie la pulse.
    await buscar(page, "adquisicion");
    await enlace(page, "Quitar filtro Palabras").focus();
    await page.goBack();
    await expect(enlace(page, "Quitar filtro Palabras")).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(await sinFoco(page)).toBe(true);
  });

  test("con el ratón, el foco llega sin anillo", async ({ page }) => {
    await abrir(page, "/analisis?unidad=52-154&dias=8-14");
    await enlace(page, "Quitar este filtro").click();
    await expect(barra(page)).toBeFocused();
    await expect(barra(page)).toHaveCSS("outline-style", "none");
    await enlace(page, "Quitar filtro Unidad").click();
    await expect(masFiltro(page)).toBeFocused();
    await expect(masFiltro(page)).toHaveCSS("outline-style", "none");
  });

  test("el buscador sigue a la búsqueda aunque ya no se vuelva a montar", async ({
    page,
  }) => {
    await abrir(page, "/analisis?pestana=procesos");
    const todas = page.getByRole("button", { name: "Todas las palabras" });
    const cualquiera = page.getByRole("button", { name: /^Cualquiera de/ });
    const ayuda = page.getByRole("note");
    await cualquiera.click();
    await page.getByRole("button", { name: "¿Cómo buscar?" }).click();
    await expect(ayuda).toBeVisible();
    await buscar(page, "jeringas,  adquisicion");
    await expect(page).toHaveURL(/q=jeringas\+OR\+adquisicion/);
    await expect(campo(page)).toHaveValue("jeringas, adquisicion");
    await expect(cualquiera).toHaveAttribute("aria-pressed", "true");
    await expect(ayuda).toHaveCount(0);
    await enlace(page, "Quitar filtro Palabras").click();
    await expect(campo(page)).toHaveValue("");
    await expect(todas).toHaveAttribute("aria-pressed", "true");
    await page.goBack();
    await expect(campo(page)).toHaveValue("jeringas, adquisicion");
    await expect(cualquiera).toHaveAttribute("aria-pressed", "true");
  });
});

test("en el teléfono, al buscar el foco pasa a «Analizar» y se cierra el teclado", async ({
  browser,
}, info) => {
  test.skip(info.project.name !== "390", "solo en pantallas táctiles");
  const contexto = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await contexto.newPage();
  for (const ruta of ["/analisis", "/analisis?pestana=procesos"]) {
    await page.goto(ruta);
    await esperarHidratacion(page, ".caja-q");
    await page.getByLabel("Qué buscas").fill("adquisicion");
    await page.getByLabel("Qué buscas").press("Enter");
    await expect(page.locator(".kpis")).toContainText("9");
    await expect(page.getByRole("button", { name: "Analizar" })).toBeFocused();
  }
  await contexto.close();
});

test("el nombre de la pestaña es el que se ve en el punto de corte", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto("/analisis?pestana=procesos");
  for (const [ancho, nombre] of [
    [619, "Cercanas 3"],
    [700, "Compras cercanas 3"],
    [619, "Cercanas 3"],
  ] as const) {
    // Contenedor angosto en una ventana ancha, como con la barra de
    // desplazamiento a la vista: el nombre sigue a lo que se ve.
    await page.locator(".rg").evaluate((e, px) => {
      (e as HTMLElement).style.width = `${px}px`;
    }, ancho);
    await expect(pestanas(page).nth(4)).toHaveAccessibleName(nombre);
    await expect(
      pestanas(page).nth(4).locator("span:visible").first(),
    ).toHaveText(nombre.replace(" 3", ""));
  }
});

for (const [pestana, nombre] of [
  ["", "Procesos"],
  ["unidad", "Procesos por unidad"],
  ["proveedor", "Procesos por proveedor"],
  ["producto", "Procesos por producto"],
  ["cercanas", "Compras cercanas"],
] as const) {
  test(`tabla «${nombre}»: caption, y su caja no hace scroll`, async ({
    page,
  }) => {
    await page.goto(
      pestana === ""
        ? "/analisis?pestana=procesos"
        : `/analisis?pestana=${pestana}`,
    );
    await expect(page.getByRole("table", { name: nombre })).toBeAttached();
    const contenedor = page.locator(".scroll.tw2");
    // Con overflow, la cabecera fija quedaría atada a la caja.
    await expect(contenedor).toHaveCSS("overflow-x", "visible");
    // Todo cabe: sin rol ni parada de foco.
    await expect(contenedor).not.toHaveAttribute("role", /.*/);
    await expect(contenedor).not.toHaveAttribute("tabindex", /.*/);
  });
}

test("quitar una ficha cambia la URL y los resultados", async ({ page }) => {
  await page.goto("/analisis?unidad=52-154");
  const procesos = pestanas(page).first().locator(".n");
  await expect(procesos).toHaveText("6");
  await page.getByRole("link", { name: "Quitar filtro Unidad" }).click();
  await expect(page).toHaveURL(/\/analisis\?pestana=procesos$/);
  await expect(procesos).not.toHaveText("6");
});

test("el error del filtro marca aria-invalid en el campo", async ({ page }) => {
  await page.goto("/analisis?pestana=procesos");
  await page.getByRole("button", { name: "Filtro" }).click();
  await page.getByLabel("Filtrar por").click();
  await page.getByRole("option", { name: "Unidad" }).click();
  const valor = page.getByLabel("Valor");
  await valor.fill("zzzz no existe");
  await page.getByRole("button", { name: "Agregar" }).click();
  await expect(valor).toHaveAttribute("aria-invalid", "true");
  const error = page.getByRole("alert").filter({ hasText: "Elige" });
  await expect(error).toContainText("Elige una unidad");
  await expect(error).toHaveCSS("border-left", "3px solid rgb(22, 27, 34)");
  const id = await error.getAttribute("id");
  await expect(valor).toHaveAttribute("aria-describedby", id ?? "");
  await expect(page).toHaveURL(/\/analisis\?pestana=procesos$/);
});

test("una sugerencia de la base agrega el filtro", async ({ page }) => {
  await page.goto("/analisis?pestana=procesos");
  await page.getByRole("button", { name: "Filtro" }).click();
  await page.getByLabel("Filtrar por").click();
  await page.getByRole("option", { name: "Entidad" }).click();
  const valor = page.getByLabel("Valor");
  await valor.fill("seguridad social");
  const opcion = page.locator("datalist option").first();
  await expect(opcion).toHaveAttribute("value", /\(2342855\)$/);
  await valor.fill((await opcion.getAttribute("value")) ?? "");
  await page.getByRole("button", { name: "Agregar" }).click();
  await expect(page).toHaveURL(/entidad=2342855/);
  await expect(page.locator(".flt").first()).toContainText("Entidad");
});

test("«IGSS» con una sola sugerencia se acepta; el panel sigue abierto", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos");
  await page.getByRole("button", { name: "Filtro" }).click();
  await page.getByLabel("Filtrar por").click();
  await page.getByRole("option", { name: "Entidad" }).click();
  await page.getByLabel("Valor").fill("IGSS");
  await page.getByLabel("Valor").press("Enter");
  await expect(page).toHaveURL(/entidad=2342855/);
  await expect(page.getByLabel("Filtrar por")).toBeFocused();
  await expect(page.getByLabel("Valor")).toHaveValue("");
});

test("«hospital» con varias unidades: el error dice cuántas", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos");
  await page.getByRole("button", { name: "Filtro" }).click();
  await page.getByLabel("Filtrar por").click();
  await page.getByRole("option", { name: "Unidad" }).click();
  await page.getByLabel("Valor").fill("hospital");
  await page.getByRole("button", { name: "Agregar" }).click();
  await expect(page.locator(".addf .err")).toHaveText(
    /^Hay (\d|8 o más) unidades con «hospital»/,
  );
  await expect(page).toHaveURL(/\/analisis\?pestana=procesos$/);
});

test("sin resultados con varias palabras: ofrece la que sí da", async ({
  page,
}) => {
  await page.goto(
    `/analisis?q=${encodeURIComponent("¿Cuánto tarda el IGSS en adjudicar?")}`,
  );
  await expect(page.getByText("No encontramos procesos")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Filtrar por entidad: IGSS" }),
  ).toBeVisible();
  await page.goto("/analisis?q=guantes+jeringas");
  await page.getByRole("link", { name: "Prueba con «jeringas»" }).click();
  await expect(page).toHaveURL(/q=jeringas$/);
  await expect(page.locator(".kpi .t-fig").first()).toHaveText("1");
});

test("solo procesos sin días de evaluación: dice cuántos y deja descargar", async ({
  page,
}) => {
  await page.goto("/analisis?unidad=148-1");
  await expect(page.locator("#resultados .aviso")).toHaveText(
    /^Hay 1 proceso adjudicado con estos filtros, sin días de evaluación\./,
  );
  await expect(page.getByText("No encontramos procesos")).toHaveCount(0);
  await esperarHidratacion(page, ".dl");
  await page.locator("summary", { hasText: "Descargar CSV" }).click();
  await sinDesplazamiento(page);
  const enlace = page.getByRole("link", { name: "Una fila por proceso" });
  await expect(enlace).toHaveAttribute("href", "/analisis/csv?unidad=148-1");
  const { violations } = await new AxeBuilder({ page })
    .exclude("nextjs-portal")
    .analyze();
  expect(violations).toEqual([]);
  const csv = await page.request.get("/analisis/csv?unidad=148-1");
  // 2 filas de notas, los encabezados y el proceso: ninguno más.
  const lineas = (await csv.text()).trim().split(/\r?\n/);
  expect(lineas).toHaveLength(4);
  expect(lineas[3]).toContain("32593244");
  // Con un tramo de días el CSV tampoco trae nada: el aviso de siempre.
  await page.goto("/analisis?unidad=148-1&dias=8-14");
  await expect(page.getByText("No encontramos procesos")).toBeVisible();
  await expect(page.getByText("Descargar CSV")).toHaveCount(0);
  // En las demás pestañas el rango no cuenta, tampoco para el CSV.
  await page.goto("/analisis?unidad=148-1&dias=8-14&pestana=unidad");
  await expect(page.locator("#resultados .aviso")).toHaveText(
    /^Hay 1 proceso adjudicado con estos filtros, sin días de evaluación\./,
  );
  await expect(page.locator(".dl-m a").first()).toHaveAttribute(
    "href",
    "/analisis/csv?unidad=148-1",
  );
});

test("el CSV usa el rango de días solo en Procesos, como la tabla", async ({
  page,
}, info) => {
  const filas = async (href: string) => {
    const csv = await page.request.get(href);
    // Sin las 2 filas de notas ni los encabezados.
    return (await csv.text()).trim().split(/\r?\n/).length - 3;
  };
  // Con el menú cerrado, el enlace no tiene rol.
  const enlace = page.locator(".dl-m a", { hasText: "Una fila por proceso" });
  const sinDias = "/analisis/csv?entidad=2342855";
  const conDias = `${sinDias}&dias=8-14`;
  expect(await filas(conDias)).toBeLessThan(await filas(sinDias));
  await page.goto("/analisis?entidad=2342855&dias=8-14");
  await esperarHidratacion(page, ".tabs");
  await expect(enlace).toHaveAttribute("href", conDias);
  await expect(page.locator(".procs tbody tr")).toHaveCount(
    await filas(conDias),
  );
  const cifra = page.locator(".kpi .t-fig").first();
  for (const [i, nombre] of [
    [1, "unidad"],
    [2, "proveedor"],
    [3, "producto"],
    [4, "cercanas"],
  ] as const) {
    await pestanas(page).nth(i).click();
    await expect(page).toHaveURL(new RegExp(`dias=8-14.*pestana=${nombre}`));
    await expect(enlace).toHaveAttribute("href", sinDias);
    // Archivo, conteo y notas hablan de lo mismo: las cifras más los que no
    // tienen días de evaluación.
    const sin = (await filas(sinDias)) - Number(await cifra.innerText());
    const nota = page.locator(".dl-m p", { hasText: "El total incluye" });
    await expect(nota).toHaveCount(sin > 0 ? 1 : 0);
    if (sin > 0) await expect(nota).toContainText(`incluye ${sin} proceso`);
    if (i === 1) {
      await page.locator("summary", { hasText: "Descargar CSV" }).click();
      await sinDesplazamiento(page);
      await page.screenshot({
        path: `e2e/resultados/capturas/explorar-csv-unidad-${info.project.name}.png`,
        style: "nextjs-portal { display: none }",
      });
      await page.keyboard.press("Escape");
    }
  }
  await expect(
    page.getByRole("link", { name: /^Descargar todos en CSV/ }),
  ).toHaveAttribute("href", `${sinDias}&por=grupo`);
  await pestanas(page).nth(0).click();
  await expect(enlace).toHaveAttribute("href", conDias);
});

for (const ruta of [
  "/analisis?pestana=procesos",
  "/analisis?pestana=unidad",
  "/analisis?pestana=cercanas",
]) {
  test(`axe sin violaciones en ${ruta}, incluido el nombre de las barras`, async ({
    page,
  }) => {
    await page.goto(ruta);
    await expect(page.locator(".hb").first()).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      // label-content-name-mismatch es experimental: se pide aparte.
      .withRules(["label-content-name-mismatch"])
      .analyze();
    expect(violations).toEqual([]);
    const todas = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      .analyze();
    expect(todas.violations).toEqual([]);
  });
}

test("con colores forzados, las barras del histograma no se pierden en el fondo", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  // Con una elegida: esa y la de la mediana llevan su propio color.
  for (const filtro of ["", "&dias=8-14"]) {
    await page.goto(`/analisis?pestana=procesos${filtro}`);
    const barras = page.locator(".hb:not(.cero) .bar i");
    await expect(barras.first()).toBeVisible();
    await expect(page.locator('.hb[aria-pressed="true"]')).toHaveCount(
      filtro ? 1 : 0,
    );
    const { fondo, colores } = await barras.evaluateAll((todas) => ({
      fondo: getComputedStyle(document.querySelector(".rg")!).backgroundColor,
      colores: todas.map((b) => getComputedStyle(b).backgroundColor),
    }));
    expect(colores.length).toBeGreaterThan(1);
    expect(colores).not.toContain(fondo);
  }
});

test("tocar una barra filtra la tabla", async ({ page }) => {
  await page.goto("/analisis?pestana=procesos");
  const barra = page.getByRole("button", { name: /8–14 días/ });
  await barra.click();
  await expect(page).toHaveURL(/dias=8-14/);
  await expect(page.locator(".selrow")).toContainText("8 a 14 días");
  await expect(page.getByRole("button", { name: /8–14 días/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("link", { name: "Quitar este filtro" }).click();
  await expect(page).not.toHaveURL(/dias=/);
});

test("el rango de días solo se anuncia en Procesos y sigue al volver", async ({
  page,
}, info) => {
  await page.goto("/analisis?entidad=2342855&dias=8-14");
  await esperarHidratacion(page, ".tabs");
  const aviso = page.locator(".selrow").filter({ hasText: "8 a 14 días" });
  const barra = page.getByRole("button", { name: /8–14 días/ });
  const actual = pestanas(page).and(page.locator('[aria-current="page"]'));
  await expect(aviso).toBeVisible();
  for (const [i, nombre] of [
    [1, "Unidad"],
    [2, "Proveedor"],
    [3, "Producto"],
    [4, "Cercanas"],
  ] as const) {
    await pestanas(page).nth(i).click();
    await expect(actual).toContainText(nombre);
    await expect(aviso).toHaveCount(0);
    await expect(barra).toHaveAttribute("aria-pressed", "false");
    if (i === 1) {
      await page.screenshot({
        path: `e2e/resultados/capturas/explorar-dias-unidad-${info.project.name}.png`,
        fullPage: true,
        style: "nextjs-portal { display: none }",
      });
    }
  }
  await pestanas(page).nth(0).click();
  await expect(aviso).toBeVisible();
  await expect(barra).toHaveAttribute("aria-pressed", "true");
  // Desde otra pestaña, la barra lleva a Procesos con el rango puesto.
  await pestanas(page).nth(1).click();
  await expect(aviso).toHaveCount(0);
  await barra.click();
  await expect(aviso).toBeVisible();
  await page.getByRole("link", { name: "Quitar este filtro" }).click();
  await expect(page).not.toHaveURL(/dias=/);
  await expect(aviso).toHaveCount(0);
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
  // Dónde quedó se anuncia solo tras el clic, no al cargar.
  const anuncio = page.getByText("Está en Búsquedas guardadas", {
    exact: false,
  });
  await expect(anuncio).toHaveCount(0);
  await page.getByRole("button", { name: "Guardar búsqueda" }).click();
  await expect(anuncio).toHaveText(
    "Está en Búsquedas guardadas, solo en este navegador, en la barra de Análisis.",
  );
  await expect(
    page.getByRole("button", { name: "Búsqueda guardada" }),
  ).toHaveAttribute("aria-pressed", "true");
  const menu = page
    .getByRole("button", { name: /Búsquedas guardadas|Más opciones/ })
    .filter({ visible: true });
  await menu.click();
  const dialogo = page.getByRole("dialog", { name: "Búsquedas guardadas" });
  await expect(dialogo).toContainText("Unidad");
  await expect(dialogo).toHaveAccessibleDescription(
    "Se guardan solo en este navegador.",
  );
  await dialogo.screenshot({
    path: `e2e/resultados/capturas/busquedas-guardadas-${test.info().project.name}.png`,
  });
});

test("si el navegador no deja guardar, lo dice", async ({ page }) => {
  // Como el modo privado de algunos navegadores: setItem lanza.
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("bloqueado", "QuotaExceededError");
    };
  });
  await page.goto("/analisis?unidad=52-154");
  await esperarHidratacion(page, "button[aria-pressed]");
  await page.getByRole("button", { name: "Guardar búsqueda" }).click();
  const fallo = page.getByText(
    "No se pudo guardar esta búsqueda en este navegador.",
  );
  await expect(fallo).toBeVisible();
  await expect(fallo).toHaveCSS("border-left", "3px solid rgb(22, 27, 34)");
  await expect(
    page.getByRole("button", { name: "Búsqueda guardada" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Guardar búsqueda" }),
  ).toHaveAttribute("aria-pressed", "false");
  await page
    .getByRole("button", { name: /Búsquedas guardadas|Más opciones/ })
    .filter({ visible: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Búsquedas guardadas" }),
  ).toHaveAccessibleDescription("Este navegador no deja guardar búsquedas.");
});

test("con la cuota llena, la nota dice que no hubo espacio", async ({
  page,
}) => {
  // La prueba chica cabe; escribir la lista, no.
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (clave: string, valor: string) {
      if (clave === "radar:analisis:busquedas") {
        throw new DOMException("cuota", "QuotaExceededError");
      }
      return original.call(this, clave, valor);
    };
  });
  await page.goto("/analisis?unidad=52-154");
  await esperarHidratacion(page, "button[aria-pressed]");
  await page.getByRole("button", { name: "Guardar búsqueda" }).click();
  await expect(
    page.getByText("No se pudo guardar esta búsqueda en este navegador."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Guardar búsqueda" }),
  ).toHaveAttribute("aria-pressed", "false");
  await page
    .getByRole("button", { name: /Búsquedas guardadas|Más opciones/ })
    .filter({ visible: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Búsquedas guardadas" }),
  ).toHaveAccessibleDescription(
    "No hubo espacio para guardar la última búsqueda. Las de esta lista siguen guardadas en este navegador.",
  );
});

test("si quitar una búsqueda falla, lo dice y sigue guardada", async ({
  page,
}) => {
  await page.goto("/analisis?unidad=52-154");
  await esperarHidratacion(page, "button[aria-pressed]");
  await page.getByRole("button", { name: "Guardar búsqueda" }).click();
  await expect(
    page.getByRole("button", { name: "Búsqueda guardada" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (clave: string, valor: string) {
      if (clave === "radar:analisis:busquedas") {
        throw new DOMException("cuota", "QuotaExceededError");
      }
      return original.call(this, clave, valor);
    };
  });
  await page.getByRole("button", { name: "Búsqueda guardada" }).click();
  await expect(
    page.getByText("No se pudo quitar. Sigue en Búsquedas guardadas."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Búsqueda guardada" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("button", { name: /Búsquedas guardadas|Más opciones/ })
    .filter({ visible: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Búsquedas guardadas" }),
  ).toHaveAccessibleDescription("Se guardan solo en este navegador.");
});

test("al guardar la búsqueda 31 dice cuál salió, solo en esa búsqueda", async ({
  page,
}) => {
  const larga = "A1".repeat(30);
  await page.addInitScript((titulo) => {
    localStorage.setItem(
      "radar:analisis:busquedas",
      JSON.stringify(
        Array.from({ length: 30 }, (_, i) => ({
          consulta: `unidad=${i + 1}`,
          titulo: i === 29 ? titulo : `Unidad ${i + 1}`,
          guardada: "2026-11-01T12:00:00Z",
          corte: null,
        })),
      ),
    );
  }, larga);
  await page.goto("/analisis?unidad=52-154");
  await esperarHidratacion(page, "button[aria-pressed]");
  await page.getByRole("button", { name: "Guardar búsqueda" }).click();
  const aviso = page.getByText(/^Guardada\. Ya tenías 30/);
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText(`«${larga}»`);
  await sinDesplazamiento(page);
  await pestanas(page).filter({ hasText: "unidad" }).click();
  await expect(page).toHaveURL(/pestana=unidad/);
  await expect(
    page.getByRole("button", { name: "Guardar búsqueda" }),
  ).toBeVisible();
  await expect(aviso).toHaveCount(0);
});

test("Escape cierra «Búsquedas guardadas» y devuelve el foco a su botón", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos");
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
  await page.goto("/analisis?pestana=procesos");
  const menu = page.locator("summary", { hasText: "Descargar CSV" });
  // Visible antes de enfocar: el contenido transmitido se mueve tras «load».
  await expect(menu).toBeVisible();
  await menu.focus();
  await page.keyboard.press("Enter");
  const porProceso = page.getByRole("link", { name: "Una fila por proceso" });
  const porProveedor = page.getByRole("link", {
    name: "Una fila por proveedor adjudicado",
  });
  await expect(porProveedor).toBeVisible();
  await expect(
    page.getByText("Las 2 primeras filas son la fecha de corte y los filtros."),
  ).toBeVisible();
  await expect(page.getByText("Pesa menos de 1 MB.")).toBeVisible();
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

test("al tocar una opción del CSV avisa que se prepara", async ({ page }) => {
  await page.goto("/analisis?pestana=procesos");
  const menu = page.locator("summary", { hasText: "Descargar CSV" });
  await expect(menu).toBeVisible();
  await esperarHidratacion(page, ".dl");
  await menu.click();
  const descarga = page.waitForEvent("download");
  await page.getByRole("link", { name: "Una fila por proceso" }).click();
  const aviso = page.locator(".bt [aria-live=polite]", {
    hasText: "Preparando el CSV",
  });
  await expect(aviso).toHaveText(
    "Preparando el CSV… tu navegador lo mostrará en unos segundos.",
  );
  expect((await descarga).suggestedFilename()).toMatch(/\.csv$/);
  await expect(aviso).toHaveCount(0, { timeout: 10_000 });
});

for (const ancho of [360, 390, 412] as const) {
  test(`el modo de palabras no desborda a ${ancho}`, async ({ page }, info) => {
    test.skip(info.project.name !== "390", "mide anchos de celular");
    await page.setViewportSize({ width: ancho, height: 844 });
    await page.goto("/analisis?pestana=procesos");
    await page.evaluate(() => document.fonts.ready);
    const botones = page.locator(".modo-q .btn");
    await expect(botones).toHaveCount(2);
    for (const boton of await botones.all()) {
      const caja = await boton.evaluate((el) => ({
        scroll: el.scrollWidth,
        cliente: el.clientWidth,
      }));
      expect(caja.scroll).toBeLessThanOrEqual(caja.cliente);
    }
    await sinDesplazamiento(page);
    if (ancho === 390) {
      const y = (await page.locator(".kpi").first().boundingBox())!.y;
      expect(y).toBeLessThan(800);
    }
  });
}

test("varios términos con «cualquiera» arman la unión en la URL", async ({
  page,
}) => {
  await page.goto("/analisis?entidad=2342855");
  await page.getByLabel("Qué buscas").fill("guantes, mascarillas, jeringas");
  await page
    .getByRole("button", { name: "Cualquiera de estas palabras" })
    .click();
  await page.getByRole("button", { name: "Analizar" }).click();
  await expect(page).toHaveURL(
    /[?&]q=guantes\+OR\+mascarillas\+OR\+jeringas(&|$)/,
  );
  await expect(page).toHaveURL(/entidad=2342855/);
  await expect(page.getByLabel("Qué buscas")).toHaveValue(
    "guantes, mascarillas, jeringas",
  );
});

// ─── Compras cercanas ───────────────────────────────────────────────────────

/** Palabras que califican: nunca en la pestaña ni en la ficha. */
const PROHIBIDAS =
  /fraccionamiento|irregular|sospech|alerta roja|riesgo|fraude|ilegal/i;

const GRUPO_CAMIP = "U52-154-P735442-C10578-20261118";

test("compras cercanas: conteo, lista por suma y aviso siempre visible", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos");
  const pestana = pestanas(page).filter({
    hasText: /Cercanas|Compras cercanas/,
  });
  await expect(pestana.locator(".n")).toHaveText("3");
  await pestana.click();
  await expect(page).toHaveURL(/pestana=cercanas/);
  const panel = page.locator("#panel-analisis");
  await expect(panel).toContainText(
    "Compras directas de la misma unidad al mismo proveedor, cada una por debajo de Q90,000, que juntas pasan de Q90,000 en pocos días. Si el título trae código IGSS, son del mismo producto; si no, el grupo es solo de unidad y proveedor («Sin código de producto»).",
  );
  const filas = panel.locator("tbody > tr:first-child");
  await expect(filas).toHaveCount(3);
  await expect(panel.locator(".cc-n li .mut").first()).toHaveText(
    "· 18 nov 2026",
  );
  await expect(filas.first()).toContainText("Código IGSS 10578");
  await expect(filas.first()).toContainText("6 compras el 18 nov 2026");
  await expect(filas.first()).toContainText("cada una por Q88,972.80");
  await expect(filas.first()).toContainText("6 de 6 entre Q85,000 y Q90,000");
  await expect(filas.first()).toContainText("Q533,836.80");
  await expect(filas.first()).toContainText("NIT 735442");
  await expect(filas.nth(1)).toContainText("Sin código de producto");
  await expect(filas.nth(2)).toContainText(
    "mediana Q82,350.00, de Q80,700.00 a Q84,000.00",
  );
  await expect(panel).toContainText(
    "Esto es un indicador, no una acusación. Varias compras cercanas pueden tener razones legales; revisa los documentos de cada NOG en Guatecompras antes de sacar conclusiones.",
  );
  expect(await panel.innerText()).not.toMatch(PROHIBIDAS);
  await sinDesplazamiento(page);
});

test("compras cercanas: el selector de ventana cambia la URL y los grupos", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=cercanas");
  const mismoDia = page.getByRole("link", { name: "Mismo día" });
  const siete = page.getByRole("link", {
    name: "Hasta 7 días entre una y otra",
  });
  await expect(mismoDia).toHaveAttribute("aria-current", "true");
  await siete.click();
  await expect(page).toHaveURL(/ventana=7/);
  await expect(siete).toHaveAttribute("aria-current", "true");
  await expect(page.locator("#panel-analisis")).toContainText("3 grupos");
  await mismoDia.click();
  await expect(page).not.toHaveURL(/ventana=/);
  // Una unidad con procesos y sin grupos: el estado vacío.
  await page.goto("/analisis?pestana=cercanas&unidad=312-2");
  await expect(page.locator("#panel-analisis")).toContainText(
    "Con estos filtros no hay compras cercanas que sumen más de Q90,000.",
  );
  await expect(page.locator("#panel-analisis")).toContainText(
    "Esto es un indicador, no una acusación.",
  );
});

test.describe("compras cercanas sin días de evaluación (281-2)", () => {
  async function consultar(sql: string, valores: unknown[] = []) {
    const db = crearCliente(urlBase());
    await db.connect();
    try {
      return (await db.query(sql, valores)).rows;
    } finally {
      await db.end();
    }
  }
  let procesos: string;
  let mismoDia: string;

  test.beforeAll(async () => {
    [{ procesos }] = await consultar(
      `SELECT json_agg(json_build_object('nog', nog, 'dias', dias_evaluacion,
         'cierre', cierre_ofertas))::text AS procesos
       FROM tenders WHERE unit_gcuc = '281-2'`,
    );
    [{ mismoDia }] = await consultar(
      `SELECT json_agg(c)::text AS "mismoDia" FROM compras_cercanas AS c
       WHERE unit_gcuc = '281-2' AND ventana = 0`,
    );
    await consultar(
      `UPDATE tenders SET dias_evaluacion = NULL, cierre_ofertas = NULL
       WHERE unit_gcuc = '281-2'`,
    );
  });
  test.afterAll(async () => {
    await consultar(
      `UPDATE tenders AS t
       SET dias_evaluacion = v.dias, cierre_ofertas = v.cierre
       FROM json_to_recordset($1::json)
         AS v(nog bigint, dias int, cierre timestamptz)
       WHERE t.nog = v.nog`,
      [procesos],
    );
  });

  test("muestra los grupos y su CSV, y las pestañas van y vuelven", async ({
    page,
  }, info) => {
    const panel = page.locator("#panel-analisis");
    await page.goto("/analisis?unidad=281-2&pestana=cercanas&dias=8-14");
    await expect(panel.locator("tbody")).toHaveCount(1);
    await expect(panel).toContainText("Q179,721.00");
    await expect(page.locator("#resultados .aviso")).toHaveText(
      /^Hay 3 procesos adjudicados con estos filtros, sin días de evaluación\..*salvo «Compras cercanas»/,
    );
    await expect(page.locator(".kpis, .sh")).toHaveCount(0);
    const enlace = panel.getByRole("link", { name: /Descargar todos en CSV/ });
    await expect(enlace).toHaveAttribute(
      "href",
      "/analisis/csv?unidad=281-2&por=grupo",
    );
    const csv = await page.request.get("/analisis/csv?unidad=281-2&por=grupo");
    // 2 filas de notas, los encabezados y las 2 compras.
    expect((await csv.text()).trim().split(/\r?\n/)).toHaveLength(5);
    await sinDesplazamiento(page);
    const { violations } = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      .analyze();
    expect(violations).toEqual([]);
    const captura = (nombre: string) =>
      page.screenshot({
        path: `e2e/resultados/capturas/explorar-${nombre}-${info.project.name}.png`,
        fullPage: true,
        style: "nextjs-portal { display: none }",
      });
    await captura("cercanas-sin-dias");

    const aviso = await marcarAviso(page);
    await pestanas(page).filter({ hasText: "Procesos" }).click();
    await expect(page).toHaveURL(/\/analisis\?unidad=281-2$/);
    await expect(aviso).toHaveText("Procesos: 3 procesos");
    await expect(panel.locator("tbody")).toHaveCount(0);
    await expect(page.getByText("Hay 3 procesos adjudicados")).toBeVisible();
    await sinDesplazamiento(page);
    await captura("procesos-sin-dias");
    await pestanas(page).filter({ hasText: "ercanas" }).click();
    await expect(panel.locator("tbody")).toHaveCount(1);
    await expect(aviso).toHaveText("Compras cercanas: 1 grupo");
  });

  test("sin ningún proceso, «Procesos» lo anuncia una vez, en la región de siempre", async ({
    page,
  }) => {
    // El periodo de los procesos es el de publicación; el de los grupos, el de
    // adjudicación: puede haber grupos y ningún proceso.
    await consultar(
      `UPDATE compras_cercanas SET fecha = fecha + interval '1 month'
       WHERE unit_gcuc = '281-2' AND ventana = 0`,
    );
    try {
      await page.goto(
        "/analisis?unidad=281-2&desde=2026-12&hasta=2026-12&pestana=cercanas",
      );
      const aviso = await marcarAviso(page);
      await escuchar(page);
      const texto =
        "No encontramos procesos con estos filtros. Quita el periodo o usa una palabra más general.";
      await seOye(
        page,
        () => pestanas(page).filter({ hasText: "Procesos" }).click(),
        texto,
      );
      await expect(aviso).toHaveText(texto);
      await expect(page.locator("#resultados .aviso")).toContainText(texto);
      await seOye(
        page,
        () => pestanas(page).filter({ hasText: "ercanas" }).click(),
        "Compras cercanas: 1 grupo",
      );
    } finally {
      await consultar(
        `UPDATE compras_cercanas SET fecha = fecha - interval '1 month'
         WHERE unit_gcuc = '281-2' AND ventana = 0`,
      );
    }
  });

  test("con grupos solo a 7 días, se llega a ellos y «Mismo día» deja volver", async ({
    page,
  }) => {
    await consultar(
      "DELETE FROM compras_cercanas WHERE unit_gcuc = '281-2' AND ventana = 0",
    );
    try {
      const panel = page.locator("#panel-analisis");
      await page.goto("/analisis?unidad=281-2");
      await pestanas(page).filter({ hasText: "ercanas" }).click();
      await expect(page).toHaveURL(/ventana=7/);
      await expect(panel.locator("tbody")).toHaveCount(1);
      await panel.getByRole("link", { name: "Mismo día" }).click();
      await expect(panel).toContainText(
        "Con estos filtros no hay compras cercanas",
      );
      await panel.getByRole("link", { name: /Hasta 7 días/ }).click();
      await expect(panel.locator("tbody")).toHaveCount(1);
    } finally {
      await consultar(
        `INSERT INTO compras_cercanas
         SELECT * FROM json_populate_recordset(NULL::compras_cercanas, $1::json)`,
        [mismoDia],
      );
    }
  });
});

test("compras cercanas: los NOG del grupo llevan a la ficha y al CSV", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=cercanas&unidad=52-154");
  const grupo = page.locator("#panel-analisis tbody").first();
  await grupo.getByText("Ver los 6 NOG").click();
  const nogs = grupo.locator("li a");
  await expect(nogs).toHaveCount(6);
  await expect(nogs.first()).toHaveAttribute(
    "href",
    "/analisis/proceso/32132468?unidad=52-154&pestana=cercanas",
  );
  await expect(
    grupo.getByRole("link", { name: "Ver los 6 en CSV" }),
  ).toHaveAttribute(
    "href",
    `/analisis/csv?unidad=52-154&por=grupo&grupo=${GRUPO_CAMIP}`,
  );
  await sinDesplazamiento(page);
});

test("ficha de 32132468: bloque de compras cercanas; 31219187 sin él", async ({
  page,
}, info) => {
  await page.goto("/analisis/proceso/32132468");
  const bloque = page.getByRole("region", { name: "Compras cercanas" });
  await expect(bloque).toContainText(
    "Este proceso es una de 6 compras directas del mismo producto, de esta unidad al mismo proveedor, el 18 nov 2026, que suman Q533,836.80. Cada una por Q88,972.80.",
  );
  await expect(bloque.locator("li a")).toHaveCount(5);
  await expect(bloque).toContainText("Esto es un indicador, no una acusación.");
  await expect(
    bloque.getByRole("link", { name: "Ver el grupo en Explorar" }),
  ).toHaveAttribute(
    "href",
    "/analisis?unidad=52-154&proveedor=GT-NIT-735442&desde=2026-11&hasta=2026-11&pestana=cercanas",
  );
  expect(await bloque.innerText()).not.toMatch(PROHIBIDAS);
  await sinDesplazamiento(page);
  await page.screenshot({
    path: `e2e/resultados/capturas/proceso-cercanas-${info.project.name}.png`,
    fullPage: true,
    style: "nextjs-portal { display: none }",
  });
  await page.goto("/analisis/proceso/31219187");
  await expect(page.locator("h1")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Compras cercanas" }),
  ).toHaveCount(0);
});

test("el menú de descarga flota: no mueve ni estira los otros botones", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos");
  await esperarHidratacion(page, "details.dl");
  const guardar = page.getByRole("button", { name: "Guardar búsqueda" });
  const kpis = page.getByRole("region", { name: "Cifras principales" });
  const antes = [await guardar.boundingBox(), await kpis.boundingBox()];
  const menu = page.locator("summary", { hasText: "Descargar CSV" });
  await menu.click();
  const porProceso = page.getByRole("link", { name: "Una fila por proceso" });
  await expect(porProceso).toBeVisible();
  expect([await guardar.boundingBox(), await kpis.boundingBox()]).toEqual(
    antes,
  );
  await sinDesplazamiento(page);
  // Escape lo cierra y el foco vuelve al botón.
  await page.keyboard.press("Escape");
  await expect(porProceso).toBeHidden();
  await expect(menu).toBeFocused();
  // Un clic fuera también.
  await menu.click();
  await expect(porProceso).toBeVisible();
  await page.locator("h1").click();
  await expect(porProceso).toBeHidden();
});

test("Análisis no ofrece un buscador que solo filtra la página", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos");
  await expect(page.locator(".exp .recs tbody tr").first()).toBeVisible();
  await expect(page.getByLabel("Buscar en esta tabla")).toHaveCount(0);
});

test("«¿Cómo buscar?» no tapa «Analizar» y se cierra con Escape o clic afuera", async ({
  page,
}) => {
  const ancho = page.viewportSize()!.width;
  for (const ruta of ["/analisis", "/analisis?pestana=procesos"]) {
    await page.goto(ruta);
    const boton = page.getByRole("button", { name: "¿Cómo buscar?" });
    await esperarHidratacion(page, ".ayuda-q button");
    await boton.click();
    const pop = page.locator(".pop-q");
    await expect(pop).toBeVisible();
    const caja = (await pop.boundingBox())!;
    expect(caja.width).toBeGreaterThan(200);
    expect(caja.x + caja.width).toBeLessThanOrEqual(ancho);
    const analizar = page.getByRole("button", { name: "Analizar" });
    const envio = (await analizar.boundingBox())!;
    expect(envio.y + envio.height).toBeLessThanOrEqual(caja.y);
    await page.keyboard.press("Escape");
    await expect(pop).toBeHidden();
    await expect(boton).toBeFocused();
    await boton.click();
    await expect(pop).toBeVisible();
    await page.locator("h1").click();
    await expect(pop).toBeHidden();
    // Con la ayuda abierta, un solo clic en «Analizar» envía.
    await boton.click();
    await page.getByLabel("Qué buscas").fill("mejoramiento");
    await expect(pop).toBeVisible();
    await analizar.click();
    await expect(page).toHaveURL(/q=mejoramiento/);
  }
});

test("Analizar no escribe OR en el textarea y marca resultados ocupados", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos");
  await page.getByLabel("Qué buscas").fill("guantes, mascarillas");
  await page
    .getByRole("button", { name: "Cualquiera de estas palabras" })
    .click();
  await page.route("**/analisis?**", async (ruta) => {
    await new Promise((listo) => setTimeout(listo, 800));
    await ruta.continue();
  });
  const envio = page.getByRole("button", { name: "Analizar" }).click();
  await expect(page.locator("#resultados")).toHaveAttribute(
    "aria-busy",
    "true",
  );
  await expect(page.getByLabel("Qué buscas")).toHaveValue(
    "guantes, mascarillas",
  );
  await envio;
  await expect(page).toHaveURL(/q=guantes\+OR\+mascarillas/);
});

test("Por página marca la zona ocupada", async ({ page }) => {
  await page.goto("/analisis?pestana=procesos");
  await page.route("**/analisis?**", async (ruta) => {
    await new Promise((listo) => setTimeout(listo, 800));
    await ruta.continue();
  });
  await page.getByRole("combobox", { name: "Por página" }).click();
  const cambio = page.getByRole("option", { name: "50" }).click();
  await expect(page.locator("#resultados")).toHaveAttribute(
    "aria-busy",
    "true",
  );
  await cambio;
  await expect(page).toHaveURL(/por=50/);
});

test("la paginación alinea Anterior y Siguiente", async ({ page }, info) => {
  test.skip(info.project.name !== "1440", "mide la paginación a 1440");
  await page.goto("/analisis?pagina=2");
  const anterior = page.locator(".pag-b").getByText("← Anterior");
  const siguiente = page.locator(".pag-b").getByText("Siguiente →");
  await expect(anterior).toBeVisible();
  await expect(siguiente).toBeVisible();
  const a = await anterior.boundingBox();
  const s = await siguiente.boundingBox();
  expect(Math.abs(a!.y + a!.height / 2 - (s!.y + s!.height / 2))).toBeLessThan(
    2,
  );
});

// ─── Ajustes del 24 dic 2026 ────────────────────────────────────────────────

test("la cabecera de la tabla queda a la vista bajo el encabezado al bajar", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "1440", "por debajo de 1200 px son tarjetas");
  for (const pestana of ["procesos", "unidad"]) {
    await page.goto(`/analisis?pestana=${pestana}&por=50`);
    const cabecera = page.locator("#panel-analisis th").first();
    await expect(cabecera).toBeVisible();
    await page
      .locator("#panel-analisis tbody tr")
      .nth(12)
      .evaluate((fila) => {
        fila.scrollIntoView({ block: "center" });
      });
    await expect(cabecera).toBeInViewport();
    const sitio = (await page.locator(".top").boundingBox())!;
    expect((await cabecera.boundingBox())!.y).toBeCloseTo(
      sitio.y + sitio.height,
      0,
    );
  }
  // Volviendo con el teclado, el enlace no queda debajo de la cabecera.
  await page.goto("/analisis?pestana=procesos&por=50");
  const desde = page.locator("a.pn").nth(20);
  await expect(desde).toBeVisible();
  await esperarHidratacion(page, "a.pn");
  await desde.focus();
  for (let i = 0; i < 15; i += 1) {
    await page.keyboard.press("Shift+Tab");
    const enlace = page.locator("a.pn:focus");
    const cabecera = (await page.locator(".procs th").first().boundingBox())!;
    expect((await enlace.boundingBox())!.y).toBeGreaterThanOrEqual(
      cabecera.y + cabecera.height,
    );
  }
});

for (const ancho of [1200, 1280, 1440]) {
  // Cada equipo dibuja la letra un poco distinto: también cabe 10 % más grande.
  for (const letra of ["normal", "10 % más grande"]) {
    test(`Procesos a ${ancho}, letra ${letra}: caben las siete columnas y un monto de Q100 millones`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== "1440", "el ancho lo pone la prueba");
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.goto("/analisis?pestana=procesos");
      await expect(page.locator(".procs th")).toHaveCount(7);
      await expect(page.locator(".procs th").last()).toBeVisible();
      if (letra !== "normal") {
        await page.addStyleTag({
          content: ".procs :is(th, td) { font-size: 16.5px !important }",
        });
      }
      await page.evaluate(() => document.fonts.ready);
      const { cortadas, lineas } = await page.evaluate(() => {
        const fila = document.querySelector(".procs tbody tr")!;
        const monto = fila.querySelector(".adj")!;
        const ofertas = fila.querySelector(".of")!;
        monto.textContent = "Q100,000,000.00";
        fila.querySelector(".rng")!.textContent = "Q12,345,678 a Q100,000,000";
        ofertas.textContent = "No publicadas";
        const lineasDe = (celda: Element) => {
          const rango = document.createRange();
          rango.selectNodeContents(celda);
          return rango.getClientRects().length;
        };
        return {
          cortadas: Array.from(document.querySelectorAll(".procs :is(th, td)"))
            .filter((celda) => celda.scrollWidth > celda.clientWidth)
            .map((celda) => celda.textContent),
          lineas: { monto: lineasDe(monto), ofertas: lineasDe(ofertas) },
        };
      });
      expect(cortadas).toEqual([]);
      // «No» y «publicadas»: ninguna palabra ni el monto se parten.
      expect(lineas).toEqual({ monto: 1, ofertas: 2 });
      await sinDesplazamiento(page);
    });
  }
}

test("título recortado: el tooltip sale con el cursor y con el teclado, y Escape lo cierra", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "1440", "en tarjetas el título va completo");
  await page.goto("/analisis?pestana=procesos");
  await esperarHidratacion(page, "a.pn");
  await page.evaluate(() => document.fonts.ready);
  const tooltip = page.locator(".ptip");
  await expect(tooltip).toHaveCount(1);
  await expect(tooltip).toHaveAttribute("aria-hidden", "true");
  const recortado = page.locator("a.pn", { hasText: /^Licencias/ });
  const titulo = await recortado.innerText();
  await expect(recortado).toHaveAccessibleName(new RegExp(`^${titulo}, NOG`));

  await recortado.hover();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveText(titulo);
  // Dentro de la ventana, y el cursor puede pasar por el hueco hasta él.
  await expect(tooltip).toBeInViewport({ ratio: 1 });
  const enlace = (await recortado.boundingBox())!;
  const caja = (await tooltip.boundingBox())!;
  await page.mouse.move(enlace.x + 20, enlace.y + enlace.height + 4);
  await expect(tooltip).toBeVisible();
  await page.mouse.move(caja.x + 20, caja.y + 10, { steps: 4 });
  await expect(tooltip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();
  await page.mouse.move(2, 2);

  await recortado.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(recortado).toBeFocused();
  await expect(tooltip).toHaveText(titulo);
  await expect(tooltip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();
  await expect(recortado).toBeFocused();

  // Si el título cabe, no hay nada que completar.
  await recortado.evaluate((a) => {
    a.firstChild!.textContent = "Licencias";
  });
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(recortado).toBeFocused();
  await expect(tooltip).toBeHidden();
  await recortado.hover();
  await expect(tooltip).toBeHidden();
});

test("en tarjetas el título va completo y la unidad, sin su etiqueta", async ({
  page,
}, info) => {
  test.skip(info.project.name === "1440", "a 1440 es tabla");
  await page.goto("/analisis?pestana=procesos");
  await expect(page.locator("a.pn").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const recortados = await page
    .locator("a.pn")
    .evaluateAll(
      (enlaces) =>
        enlaces.filter((a) => a.scrollHeight > a.clientHeight + 1).length,
    );
  expect(recortados).toBe(0);
  await expect(page.locator(".procs td.u[data-l]")).toHaveCount(0);
  // Lo adjudicado, junto al rango y antes que el cierre.
  const fila = page.locator(".procs tbody tr").first();
  const y = async (celda: string) =>
    (await fila.locator(celda).boundingBox())!.y;
  expect(await y(".adj")).toBeCloseTo(await y(".rng"), 0);
  expect(await y(".adj")).toBeLessThan(await y(".dd"));
});

/** Que termine de abrir y cerrar: mientras tanto los títulos se mueven. */
const calcQuieto = (page: Page) =>
  page.waitForFunction(
    () =>
      document.querySelector("#calc")!.getAnimations({ subtree: true })
        .length === 0,
  );

test("«Cómo se calcula»: siete secciones y una sola abierta", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos#calc");
  const secciones = page.locator("#calc details");
  await expect(secciones).toHaveCount(7);
  await expect(page.locator("#calc h2")).toBeInViewport();
  for (const nombre of ["Rango de ofertas", "Archivos CSV"]) {
    await page.locator("#calc summary", { hasText: nombre }).click();
    await expect(page.locator("#calc details[open]")).toHaveCount(1);
    await expect(page.locator("#calc details[open] .calc-t")).toHaveText(
      nombre,
    );
    await calcQuieto(page);
  }
  const { violations } = await new AxeBuilder({ page })
    .exclude("nextjs-portal")
    .analyze();
  expect(violations).toEqual([]);
});

/** Toca la sección `n` y anota, cuadro por cuadro, el alto de su texto, el de
 *  la sección abierta y la opacidad del trazo que hace el signo +. */
const tocarYMedir = (page: Page, n: number) =>
  page.locator("#calc").evaluate(async (calc, i) => {
    const alto = (d: Element | null) =>
      d?.querySelector(".calc-c")!.getBoundingClientRect().height ?? 0;
    const cierra = calc.querySelector("details[open]");
    const abre = calc.querySelectorAll("details")[i]!;
    const signo = getComputedStyle(abre.querySelector(".calc-v")!);
    const cuadros: { abre: number; cierra: number; signo: number }[] = [];
    abre.querySelector("summary")!.click();
    const fin = performance.now() + 600;
    while (performance.now() < fin) {
      cuadros.push({
        abre: alto(abre),
        cierra: alto(cierra),
        signo: Number(signo.opacity),
      });
      await new Promise(requestAnimationFrame);
    }
    return cuadros;
  }, n - 1);

test("«Cómo se calcula»: abre y cierra con suavidad, o al instante si se pide menos movimiento", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos#calc");
  await esperarHidratacion(page, "#calc details");
  await page.evaluate(() => document.fonts.ready);
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    await tocarYMedir(page, 4);
    const cuadros = await tocarYMedir(page, 5);
    const final = cuadros.at(-1)!;
    expect(final.abre).toBeGreaterThan(40);
    expect(final).toMatchObject({ cierra: 0, signo: 0 });
    const lleno = Math.max(...cuadros.map((c) => c.cierra));
    const intermedios = {
      abre: cuadros.some((c) => c.abre > 1 && c.abre < final.abre - 1),
      cierra: cuadros.some((c) => c.cierra > 1 && c.cierra < lleno - 1),
      signo: cuadros.some((c) => c.signo > 0 && c.signo < 1),
    };
    const suave = reducedMotion === "no-preference";
    expect(intermedios).toEqual({ abre: suave, cierra: suave, signo: suave });
  }
});

test("«Cómo se calcula»: dos toques seguidos a la misma sección la dejan cerrada", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos#calc");
  await esperarHidratacion(page, "#calc details");
  const seccion = page.locator("#calc details").nth(3);
  const texto = seccion.locator(".calc-c");
  // El segundo toque llega con el texto a medio abrir.
  const alSegundo = await seccion.evaluate(async (el) => {
    const titulo = el.querySelector("summary")!;
    const caja = el.querySelector(".calc-c")!;
    titulo.click();
    while (caja.getBoundingClientRect().height < 5) {
      await new Promise(requestAnimationFrame);
    }
    const { height } = caja.getBoundingClientRect();
    titulo.click();
    return { height, completo: caja.scrollHeight };
  });
  expect(alSegundo.height).toBeLessThan(alSegundo.completo - 1);
  await calcQuieto(page);
  await expect(seccion).not.toHaveAttribute("open");
  await expect(texto.locator("p").first()).toBeHidden();
  expect(await texto.evaluate((el) => el.getBoundingClientRect().height)).toBe(
    0,
  );
  // Y al abrirla de nuevo, el texto sale completo.
  await seccion.locator("summary").click();
  await calcQuieto(page);
  expect(await texto.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(
    0,
  );
});

test.describe("«Cómo se calcula» sin JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("abre, deja una sola abierta y cierra", async ({ page }) => {
    await page.goto("/analisis?pestana=procesos");
    // Sin JavaScript, Next deja oculto lo que llega después del esqueleto
    // (page.tsx): se destapa para probar las secciones tal como vienen.
    await page
      .locator("div[hidden]:has(#calc)")
      .evaluate((el) => el.removeAttribute("hidden"));
    const secciones = page.locator("#calc details");
    const abiertas = page.locator("#calc details[open]");
    for (const n of [4, 5]) {
      await secciones
        .nth(n - 1)
        .locator("summary")
        .click();
      await expect(abiertas).toHaveCount(1);
      await expect(abiertas.locator(".calc-n")).toHaveText(`0${n}`);
      await expect(abiertas.locator("p").first()).toBeVisible();
    }
    await expect(secciones.nth(3).locator("p").first()).toBeHidden();
    await secciones.nth(4).locator("summary").click();
    await expect(abiertas).toHaveCount(0);
    await expect(secciones.nth(4).locator("p").first()).toBeHidden();
  });
});

test.describe("«Cómo se calcula» en el celular", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("la sección que se toca queda a la vista al cerrarse la de arriba", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "390", "a lo ancho no se sale");
    await page.goto("/analisis?pestana=procesos#calc");
    const titulo = (n: number) => page.locator("#calc summary").nth(n - 1);
    const borde = async (n: number) => (await titulo(n).boundingBox())!;
    const encabezado = page.locator(".top");
    await expect(titulo(4)).toBeVisible();
    await esperarHidratacion(page, "#calc details");
    await page.evaluate(() => document.fonts.ready);

    // Si el título ya se ve, la página no se mueve.
    await page.locator("#calc h2").evaluate((el) => {
      el.scrollIntoView({ behavior: "instant" });
    });
    const antes = await page.evaluate(() => scrollY);
    for (const visible of [1, 2]) {
      await titulo(visible).tap();
      await expect(
        page.locator("#calc details").nth(visible - 1),
      ).toHaveAttribute("open", "");
      await calcQuieto(page);
    }
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => scrollY)).toBe(antes);

    for (const tocada of [5, 7]) {
      await titulo(4).tap();
      await expect(page.locator("#calc details[open]")).toHaveCount(1);
      await calcQuieto(page);
      // El título por tocar, a 200 px: lo de arriba ya se va de la ventana.
      await titulo(tocada).evaluate((el) =>
        scrollBy({
          top: el.getBoundingClientRect().top - 200,
          behavior: "instant",
        }),
      );
      await titulo(tocada).tap();
      await expect(
        page.locator("#calc details").nth(tocada - 1),
      ).toHaveAttribute("open", "");
      await calcQuieto(page);
      await expect(titulo(tocada)).toBeInViewport({ ratio: 1 });
      const { y, height } = (await encabezado.boundingBox())!;
      await expect
        .poll(async () => (await borde(tocada)).y)
        .toBeGreaterThanOrEqual(y + height);
      await expect(titulo(tocada)).toBeFocused();
    }
  });
});

test("«Analizar» va pegado al campo y cada uno muestra su foco", async ({
  page,
}) => {
  for (const ruta of ["/analisis", "/analisis?pestana=procesos"]) {
    await page.goto(ruta);
    const campo = page.getByLabel("Qué buscas");
    const analizar = page.getByRole("button", { name: "Analizar" });
    await expect(analizar).toBeVisible();
    const c = (await campo.boundingBox())!;
    const a = (await analizar.boundingBox())!;
    expect(a.x).toBeCloseTo(c.x + c.width, 0);
    expect(a.y).toBeCloseTo(c.y, 0);
    expect(a.height).toBeCloseTo(c.height, 0);
    await campo.focus();
    await expect(campo).toHaveCSS("outline-width", "3px");
    await page.keyboard.press("Tab");
    await expect(analizar).toBeFocused();
    await expect(analizar).toHaveCSS("outline-width", "3px");
  }
});
