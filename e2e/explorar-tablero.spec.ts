import { crearCliente } from "../packages/etl/src/postgres";
import { test, expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { escuchar } from "./avisos";
import { urlBase } from "./entorno";
import { esperarHidratacion } from "./hidratacion";

declare global {
  interface Window {
    vistos: string[];
    cursores: string[];
  }
}

test("tablero, anchos, accesibilidad y entrada a Explorar", async ({
  page,
}) => {
  await page.goto("/analisis");
  await expect(page.locator(".indicadores strong")).toHaveCount(4);
  await esperarHidratacion(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("tab", { name: "Monto" }).click();
  await expect(page.locator("#mes-monto")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const grafica = page.locator("#mes-monto .mensual");
  for (const width of [320, 390, 768, 1000, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const cantidad of [5, 8]) {
      const medidas = await grafica.evaluate((caja, n) => {
        const columna = caja.firstElementChild!;
        caja.replaceChildren(
          ...Array.from({ length: n }, () => {
            const copia = columna.cloneNode(true) as HTMLElement;
            copia.querySelector("b")!.textContent = "Q2,089,419";
            return copia;
          }),
        );
        const cifras = Array.from(caja.querySelectorAll("b"));
        return {
          lineas: cifras.map((cifra) => {
            const rango = document.createRange();
            rango.selectNodeContents(cifra);
            return rango.getClientRects().length;
          }),
          filas: new Set(cifras.map((c) => c.getBoundingClientRect().top)).size,
          ancho: document.documentElement.scrollWidth,
          desplazable: caja.scrollWidth > caja.clientWidth,
        };
      }, cantidad);
      expect(medidas.lineas).toEqual(Array(cantidad).fill(1));
      expect(medidas.filas).toBe(1);
      expect(medidas.ancho).toBeLessThanOrEqual(width);
      if (width === 320 && cantidad === 8) {
        expect(medidas.desplazable).toBe(true);
        await grafica.focus();
        await expect(grafica).toBeFocused();
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual(
          [],
        );
      }
    }
  }
  await page.getByText("Ver todos los procesos", { exact: true }).click();
  await expect(page.locator("#panel-analisis")).toBeVisible();
});

test("los parámetros de campaña mantienen el tablero", async ({ page }) => {
  await page.goto("/analisis?utm_source=x");
  await expect(page.locator(".indicadores strong")).toHaveCount(4);
});

test("la unidad y su entidad no repiten «Municipalidad»", async ({ page }) => {
  for (const [ruta, filas] of [
    ["/analisis", ".tablero .unidad > div"],
    ["/analisis?pestana=unidad&por=50", ".exp .recs tbody td.t"],
  ] as const) {
    await page.goto(ruta);
    await expect(page.locator(filas).first()).toBeVisible();
    const textos = await page.locator(filas).allInnerTexts();
    const municipales = textos.filter((t) => t.startsWith("Municipalidad"));
    expect(municipales.length, ruta).toBeGreaterThan(0);
    for (const texto of municipales) {
      expect(texto).toMatch(/^Municipalidad \S/);
      expect(texto.match(/Municipalidad/g), texto).toHaveLength(1);
    }
  }
});

test("modalidad, descargas y enlaces conservan el filtro", async ({
  page,
  request,
}, info) => {
  await page.goto("/analisis");
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".fila-reparto span").last()).toBeVisible();
  await page.screenshot({
    path: `e2e/resultados/capturas/tablero-${info.project.name}.png`,
    fullPage: true,
    style: "nextjs-portal { display:none }",
  });
  const publicada = await page
    .locator(".fila-reparto span")
    .first()
    .innerText();
  await page.getByRole("combobox", { name: "Modalidad" }).click();
  await page.getByRole("option", { name: publicada, exact: true }).click();
  await page.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(page).toHaveURL(/tablero=./);
  await expect(page.locator(".unidad a").first()).toHaveAttribute(
    "href",
    /modalidad=/,
  );
  const enlaces = page.locator(".tablero a[download]");
  await expect(enlaces).toHaveCount(5);
  for (const a of await enlaces.all()) {
    const url = await a.getAttribute("href");
    expect(new URL(url!, page.url()).searchParams.get("tablero")).toEqual(
      publicada,
    );
    const res = await request.get(url!);
    expect(res.status()).toBe(200);
    const texto = await res.text();
    expect(texto).not.toContain(".. Modalidad:");
    expect(texto).toContain("CC BY 4.0");
    expect(texto).toContain("Modalidad: " + publicada);
    if (url?.includes("bloque=meses")) {
      expect(texto).toContain("incompleto");
      expect(texto).toContain(",sí");
    }
  }
  for (const q of [
    "bloque=otro",
    "bloque=meses&bloque=meses",
    "bloque=meses&q=a",
  ]) {
    expect((await request.get("/analisis/tablero/csv?" + q)).status()).toBe(
      400,
    );
  }
});

test("«Modalidad»: teclado, clic afuera, foco y nombre corregido", async ({
  page,
}) => {
  await page.goto("/analisis");
  const lista = page.getByRole("listbox");
  const modalidad = page.getByRole("combobox", { name: "Modalidad" });
  await expect(modalidad).toBeVisible();
  await esperarHidratacion(page, "#tablero");
  await expect(page.locator(".tablero select:visible")).toHaveCount(0);

  await modalidad.focus();
  await page.keyboard.press("ArrowDown");
  await expect(lista).toBeVisible();
  // El check va solo en la elegida, y el lector ya la oye por aria-selected.
  const check = lista.locator("svg");
  await expect(check).toHaveCount(1);
  await expect(check).toHaveAttribute("aria-hidden", "true");
  await expect(
    lista.getByRole("option", { selected: true }).locator("svg"),
  ).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .exclude("nextjs-portal")
    .analyze();
  expect(violations).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.keyboard.press("Escape");
  await expect(lista).toBeHidden();
  await expect(modalidad).toBeFocused();

  // Clic en algo que no recibe foco: el foco vuelve al disparador.
  await modalidad.click();
  await expect(lista).toBeVisible();
  await page.locator("h1").click();
  await expect(lista).toBeHidden();
  await expect(modalidad).toBeFocused();
  // En otro control, el foco es de ese control.
  await modalidad.click();
  await page.getByLabel("Qué buscas").click();
  await expect(lista).toBeHidden();
  await expect(page.getByLabel("Qué buscas")).toBeFocused();

  await modalidad.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(modalidad).toBeFocused();
  await expect(modalidad).not.toContainText("Todas las modalidades");
  await page.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(page).toHaveURL(/tablero=./);
  await expect(page.locator(".unidad a").first()).toHaveAttribute(
    "href",
    /modalidad=/,
  );
});

test("el enlace directo conserva el cálculo a la vista al llegar las cifras", async ({
  page,
}) => {
  test.setTimeout(180000);
  for (let i = 0; i < 5; i++) {
    await page.goto("/analisis#calc");
    await expect(page.locator(".indicadores")).toBeVisible();
    await esperarHidratacion(page);
    await expect(page.locator("#calc h2")).toBeInViewport();
    await page.goto("about:blank");
  }
});

test("una modalidad sin fechas ofrece Explorar y el tablero completo", async ({
  page,
}) => {
  const modalidad = "Adquisición Directa por Ausencia de Oferta";
  await page.goto("/analisis?" + new URLSearchParams({ tablero: modalidad }));
  await expect(
    page.getByText(
      "No hay procesos con días en evaluación para esta modalidad.",
    ),
  ).toBeVisible();
  await expect(page.getByText("Explorar esta modalidad")).toHaveAttribute(
    "href",
    "/analisis?" + new URLSearchParams({ modalidad }),
  );
  await expect(page.locator(".indicadores")).toHaveCount(0);
});

// ─── Llegar a los resultados con un enlace (#130) ───────────────────────────

test.describe("al abrir resultados con un enlace del tablero", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "1440", "no depende del ancho");
  });

  const SIN_FECHAS =
    "/analisis?" +
    new URLSearchParams({
      tablero: "Adquisición Directa por Ausencia de Oferta",
    });
  const masFiltro = (page: Page) =>
    page.getByRole("button", { name: "Filtro", exact: true });
  const verTodos = (page: Page) =>
    page.getByRole("link", { name: "Ver todos los procesos" });
  const entidad = (page: Page) => page.locator(".fila-reparto a").first();
  const unidad = (page: Page) => page.locator(".unidad a").first();
  const aviso = (page: Page) => page.locator(".exp > .sr[role=status]");
  const abrir = async (page: Page, ruta = "/analisis") => {
    await page.goto(ruta);
    await esperarHidratacion(page, ".caja-q");
    await expect(page.locator(".tablero-carga")).toHaveCount(0);
    await escuchar(page);
  };
  /** Llegó a los resultados sin que nadie los abriera con un enlace. */
  const calla = async (page: Page) => {
    await expect(masFiltro(page)).toBeVisible();
    await page.waitForTimeout(500);
    await expect(aviso(page)).toBeEmpty();
    await expect(masFiltro(page)).not.toBeFocused();
  };
  /** Los pedidos de Next esperan hasta que se llame a lo que devuelve. */
  const retener = async (page: Page) => {
    let soltar = () => {};
    const espera = new Promise<void>((listo) => {
      soltar = listo;
    });
    await page.route(/_rsc=/, async (ruta) => {
      await espera;
      await ruta.continue().catch(() => undefined);
    });
    return soltar;
  };

  for (const [nombre, ruta, enlace, frase] of [
    ["«Ver todos los procesos»", "/analisis", verTodos, /^Hay 28 procesos\.$/],
    ["una entidad", "/analisis", entidad, /^Hay \d+ procesos\.$/],
    ["una unidad", "/analisis", unidad, /^Hay \d+ procesos\.$/],
    [
      "«Explorar esta modalidad»",
      SIN_FECHAS,
      (page) => page.getByRole("link", { name: "Explorar esta modalidad" }),
      /^Hay \d+ procesos? adjudicados? con estos filtros, sin días/,
    ],
  ] as [string, string, (page: Page) => Locator, RegExp][]) {
    test(`${nombre}: dice una vez cuántos hay y el foco queda en «Filtro»`, async ({
      page,
    }) => {
      await abrir(page, ruta);
      await enlace(page).press("Enter");
      await expect(aviso(page)).toHaveText(frase);
      await page.waitForTimeout(500);
      const texto = await aviso(page).innerText();
      expect(await page.evaluate(() => window.oido)).toEqual([texto]);
      await expect(masFiltro(page)).toBeFocused();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);

      // Volver a verlos con Adelante no habla ni mueve el foco.
      await page.goBack();
      await expect(enlace(page)).toBeVisible();
      await page.goForward();
      await calla(page);
    });
  }

  test("si la persona pasa a otro control mientras carga, el foco se queda ahí", async ({
    page,
  }) => {
    await abrir(page);
    const campo = page.getByLabel("Qué buscas");
    const menu = page.getByRole("button", { name: "Búsquedas guardadas" });
    for (const [mover, donde] of [
      [() => menu.focus(), menu],
      [() => campo.focus(), campo],
      // Ese otro enlace desaparece con el tablero.
      [() => entidad(page).focus(), masFiltro(page)],
      // Un clic en blanco también es irse: el foco pasa a <main>.
      [() => page.locator("h1").click(), page.locator("#contenido")],
    ] as [() => Promise<void>, Locator][]) {
      const soltar = await retener(page);
      await verTodos(page).press("Enter");
      await mover();
      soltar();
      await expect(aviso(page)).toHaveText("Hay 28 procesos.");
      await expect(donde).toBeFocused();
      await page.unrouteAll({ behavior: "wait" });
      await page.goBack();
      await expect(entidad(page)).toBeVisible();
    }
  });

  test("si tras el enlace busca lo mismo, vale la búsqueda", async ({
    page,
  }) => {
    await abrir(page);
    const soltar = await retener(page);
    await verTodos(page).press("Enter");
    const analizar = page.getByRole("button", { name: "Analizar" });
    await analizar.press("Enter");
    soltar();
    await expect(aviso(page)).toHaveText("Hay 28 procesos.");
    await expect(analizar).toBeFocused();
  });

  test("con Ctrl abre otra pestaña y no deja nada apuntado en esta", async ({
    page,
    context,
  }) => {
    await abrir(page);
    await verTodos(page).press("Enter");
    await expect(masFiltro(page)).toBeFocused();
    await page.goBack();
    for (const clic of [
      { modifiers: ["ControlOrMeta"] as "ControlOrMeta"[] },
      { button: "middle" as const },
    ]) {
      const otra = context.waitForEvent("page");
      await verTodos(page).click(clic);
      await (await otra).close();
    }
    await page.goForward();
    await calla(page);
  });

  const menu = (page: Page) =>
    page.getByRole("button", { name: "Búsquedas guardadas" });
  const guardada = (page: Page) =>
    page.getByRole("link", { name: "Todo guardado" });
  /** Va a todos los procesos sin un enlace que apunte la llegada. */
  const empujar = (page: Page) =>
    page.evaluate(() =>
      (
        window as unknown as {
          next: { router: { push: (href: string) => void } };
        }
      ).next.router.push("/analisis?pestana=procesos"),
    );
  /** Deja guardada la búsqueda de todos los procesos. */
  const guardar = (page: Page) =>
    page.addInitScript(() =>
      localStorage.setItem(
        "radar:analisis:busquedas",
        JSON.stringify([
          {
            consulta: "",
            titulo: "Todo guardado",
            guardada: "2026-11-24T12:00:00Z",
            corte: null,
          },
          {
            consulta: "q=compra",
            titulo: "Compra",
            guardada: "2026-11-24T12:00:00Z",
            corte: null,
          },
        ]),
      ),
    );

  for (const [nombre, pulsar] of [
    ["«Ver todos los procesos»", (page) => verTodos(page).press("Enter")],
    [
      "una búsqueda guardada",
      async (page) => {
        await menu(page).press("Enter");
        await guardada(page).press("Enter");
      },
    ],
  ] as [string, (page: Page) => Promise<void>][]) {
    test(`${nombre}: una navegación cancelada no habla después en otra página`, async ({
      page,
    }) => {
      await guardar(page);
      const encabezado = page.getByRole("banner");
      // Con «Análisis» la dirección ni cambia; con «Oportunidades» se sale. Y al
      // seguir de una vez, ese otro enlace tampoco llega a responder.
      for (const [otra, deUnaVez] of [
        ["Análisis", false],
        ["Análisis", true],
        ["Oportunidades", false],
      ] as const) {
        await abrir(page);
        const soltar = await retener(page);
        await pulsar(page);
        await encabezado.getByRole("link", { name: otra }).click();
        if (!deUnaVez) {
          soltar();
        }
        if (otra === "Oportunidades") {
          await expect(page).toHaveURL(/oportunidades/);
          await encabezado.getByRole("link", { name: "Análisis" }).click();
        }
        await expect(entidad(page)).toBeVisible();
        await expect(page).toHaveURL(/\/analisis$/);
        await empujar(page);
        soltar();
        await calla(page);
        await page.unrouteAll({ behavior: "wait" });
      }
    });
  }

  // ─── Búsquedas guardadas y enlace no válido (#137) ────────────────────────

  const FICHA = "/analisis/proceso/29921414";
  const NO_VALIDO = "/analisis?pagina=999";
  const irA = async (page: Page, ruta: string) => {
    await guardar(page);
    await page.goto(ruta);
    await esperarHidratacion(page, ".barra-an button");
    await expect(page.locator(".tablero-carga")).toHaveCount(0);
    await escuchar(page);
    // El aviso del enlace no válido ya estaba en pantalla.
    await page.evaluate(() => {
      window.oido = [];
    });
  };

  for (const [origen, ruta, ...antes] of [
    ["el tablero", "/analisis"],
    ["otra búsqueda", "/analisis?q=compra"],
    ["un enlace no válido", NO_VALIDO],
    // Ahí cambia la página, y Next dice su título.
    ["una ficha", FICHA, "Next: Análisis - Radar Guatecompras"],
  ]) {
    for (const conRaton of [false, true]) {
      test(`una búsqueda guardada, desde ${origen}${conRaton ? ", con el ratón" : ""}: dice una vez cuántos hay y el foco vuelve a su botón`, async ({
        page,
      }) => {
        await irA(page, ruta!);
        await menu(page).press("Enter");
        await (conRaton
          ? guardada(page).click()
          : guardada(page).press("Enter"));
        await expect(menu(page)).toBeFocused();
        await expect(guardada(page)).toBeHidden();
        await expect(aviso(page)).toHaveText("Hay 28 procesos.");
        await page.waitForTimeout(500);
        expect(await page.evaluate(() => window.oido)).toEqual([
          ...antes,
          "Hay 28 procesos.",
        ]);
        await expect(menu(page)).toBeFocused();
        await expect(menu(page)).toHaveAttribute("aria-expanded", "false");

        if (ruta !== "/analisis?q=compra") {
          await page.goBack();
          await expect(masFiltro(page)).toHaveCount(0);
          await page.goForward();
          await calla(page);
        }
      });
    }
  }

  test("si al soltar el ratón la persona ya está en otro control, el foco se queda ahí", async ({
    page,
  }) => {
    await irA(page, "/analisis");
    await menu(page).press("Enter");
    await guardada(page).hover();
    await page.mouse.down();
    await page.keyboard.press("Shift+Tab");
    const otro = page.getByRole("link", { name: "Cómo se calcula" }).first();
    await expect(otro).toBeFocused();
    await page.mouse.up();
    await expect(aviso(page)).toHaveText("Hay 28 procesos.");
    await expect(otro).toBeFocused();
  });

  test("la búsqueda guardada que ya está abierta: no habla y el foco vuelve a su botón", async ({
    page,
  }) => {
    await irA(page, "/analisis?pestana=procesos");
    await menu(page).press("Enter");
    await guardada(page).press("Enter");
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => window.oido)).toEqual([]);
    await expect(menu(page)).toBeFocused();
  });

  test("pulsarla otra vez con el esqueleto a la vista no la calla", async ({
    page,
  }) => {
    await irA(page, "/analisis");
    const db = crearCliente(urlBase());
    await db.connect();
    try {
      await db.query("BEGIN");
      await db.query("LOCK TABLE tenders IN ACCESS EXCLUSIVE MODE");
      for (let vez = 0; vez < 2; vez++) {
        await menu(page).press("Enter");
        await guardada(page).press("Enter");
        await expect(page.locator(".sk-carga")).toBeVisible();
      }
    } finally {
      await db.end();
    }
    await expect(aviso(page)).toHaveText("Hay 28 procesos.");
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.oido)).toEqual([
      "Hay 28 procesos.",
    ]);
    await expect(menu(page)).toBeFocused();
  });

  test("una búsqueda guardada con Ctrl abre otra pestaña y no deja nada apuntado", async ({
    page,
    context,
  }) => {
    await irA(page, "/analisis");
    await verTodos(page).press("Enter");
    await expect(masFiltro(page)).toBeFocused();
    await page.goBack();
    await expect(entidad(page)).toBeVisible();
    await menu(page).press("Enter");
    const otra = context.waitForEvent("page");
    await guardada(page).click({ modifiers: ["ControlOrMeta"] });
    await (await otra).close();
    await expect(menu(page)).toBeFocused();
    await page.goForward();
    await calla(page);
  });

  test("una guardada cancelada desde una ficha no habla después", async ({
    page,
  }) => {
    await irA(page, "/analisis?q=compra");
    await page.locator("table a.pn").first().press("Enter");
    await expect(page.locator(".proc h1")).toBeVisible();
    // La ficha conserva la búsqueda: lleva los parámetros de lo que se abre.
    await expect(page).toHaveURL(/proceso\/\d+\?q=compra$/);
    const soltar = await retener(page);
    await menu(page).press("Enter");
    await page
      .getByRole("link", { name: "Compra", exact: true })
      .press("Enter");
    await page
      .getByRole("contentinfo")
      .getByRole("link", { name: "Privacidad" })
      .click();
    soltar();
    await expect(page).toHaveURL(/privacidad/);
    await page.goBack();
    await expect(page.locator(".proc h1")).toBeVisible();
    await page.goBack();
    await calla(page);
  });

  test("volver con Atrás a una ficha cancela el enlace del tablero", async ({
    page,
  }) => {
    await irA(page, FICHA);
    await page
      .getByRole("banner")
      .getByRole("link", { name: "Análisis" })
      .click();
    await expect(entidad(page)).toBeVisible();
    const soltar = await retener(page);
    await verTodos(page).press("Enter");
    await page.goBack();
    await expect(page.locator(".proc h1")).toBeVisible();
    soltar();
    await empujar(page);
    await calla(page);
  });

  test("«Ver todos los procesos» de un enlace no válido: dice una vez cuántos hay y el foco pasa a «Filtro»", async ({
    page,
  }) => {
    await irA(page, NO_VALIDO);
    await verTodos(page).press("Enter");
    await expect(aviso(page)).toHaveText("Hay 28 procesos.");
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.oido)).toEqual([
      "Hay 28 procesos.",
    ]);
    await expect(masFiltro(page)).toBeFocused();

    // Si la persona ya está en otro control, el foco se queda ahí.
    await page.goBack();
    await expect(verTodos(page)).toBeVisible();
    const soltar = await retener(page);
    await verTodos(page).press("Enter");
    await menu(page).focus();
    soltar();
    await expect(aviso(page)).toHaveText("Hay 28 procesos.");
    await expect(menu(page)).toBeFocused();
  });

  test("si se va con el esqueleto a la vista, al volver no habla", async ({
    page,
  }) => {
    // Con Atrás vuelve al tablero; con un enlace sale de Análisis.
    for (const salir of [
      async () => {
        await page.goBack();
        await expect(verTodos(page)).toBeVisible();
        return () => page.goForward();
      },
      async () => {
        await page
          .getByRole("contentinfo")
          .getByRole("link", { name: "Privacidad" })
          .click();
        await expect(page).toHaveURL(/privacidad/);
        return () => page.goBack();
      },
    ]) {
      await abrir(page);
      // La base no responde hasta soltarla: solo llega el esqueleto.
      const db = crearCliente(urlBase());
      await db.connect();
      let volver: () => Promise<unknown>;
      try {
        await db.query("BEGIN");
        await db.query("LOCK TABLE tenders IN ACCESS EXCLUSIVE MODE");
        await verTodos(page).press("Enter");
        await expect(page.locator(".sk-carga")).toBeVisible();
        volver = await salir();
      } finally {
        await db.end();
      }
      await volver();
      await calla(page);
    }
  });

  test("con el esqueleto a la vista, el foco puesto en el menú se queda", async ({
    page,
  }) => {
    await abrir(page);
    const menu = page.getByRole("button", { name: "Búsquedas guardadas" });
    const db = crearCliente(urlBase());
    await db.connect();
    try {
      await db.query("BEGIN");
      await db.query("LOCK TABLE tenders IN ACCESS EXCLUSIVE MODE");
      await verTodos(page).press("Enter");
      await expect(page.locator(".sk-carga")).toBeVisible();
      await menu.focus();
    } finally {
      await db.end();
    }
    await expect(aviso(page)).toHaveText("Hay 28 procesos.");
    await expect(menu).toBeFocused();
  });

  test("desde Inicio solo habla Next", async ({ page }) => {
    await page.goto("/");
    await esperarHidratacion(page, "header");
    await escuchar(page);
    await page
      .getByRole("banner")
      .getByRole("link", { name: "Análisis" })
      .press("Enter");
    await expect(entidad(page)).toBeVisible();
    await page.waitForTimeout(500);
    // El del tablero sale o no según lo que tarde.
    const oido = await page.evaluate(() =>
      window.oido.filter((texto) => !texto.includes("Cargando cifras…")),
    );
    expect(oido).toEqual(["Next: Análisis - Radar Guatecompras"]);
  });

  const modalidad = (page: Page) =>
    page.getByRole("combobox", { name: "Modalidad" });

  test("«Ver el tablero completo»: el foco pasa a «Modalidad»", async ({
    page,
  }) => {
    await abrir(page, SIN_FECHAS);
    await page
      .getByRole("link", { name: "Ver el tablero completo" })
      .press("Enter");
    await expect(modalidad(page)).toHaveText("Todas las modalidades");
    await expect(modalidad(page)).toBeFocused();
  });

  test("«Volver a intentar sin filtros»: si falla otra vez el foco sigue ahí; si no, pasa a «Modalidad»", async ({
    page,
  }) => {
    const db = crearCliente(urlBase());
    await db.connect();
    const volver = page.getByRole("link", {
      name: "Volver a intentar sin filtros",
    });
    // Sin la fecha de la carga no hay cifras.
    await db.query("ALTER TABLE etl_runs RENAME TO etl_runs_x");
    try {
      await abrir(page, SIN_FECHAS);
      await volver.press("Enter");
      await expect(page).toHaveURL(/\/analisis$/);
      await page.waitForTimeout(500);
      await expect(volver).toBeFocused();
    } finally {
      await db.query("ALTER TABLE etl_runs_x RENAME TO etl_runs");
      await db.end();
    }
    await volver.press("Enter");
    await expect(modalidad(page)).toBeFocused();
  });
});

// ─── Lo escrito antes de que cargue el JavaScript (#133) ────────────────────

test.describe("lo escrito antes de hidratar", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "1440", "no depende del ancho");
  });

  const campo = (page: Page) => page.getByLabel("Qué buscas");
  /** Abre sin su JavaScript; lo que devuelve lo deja cargar. */
  const abrirSinJs = async (page: Page, ruta: string) => {
    let soltar = () => {};
    const espera = new Promise<void>((listo) => {
      soltar = listo;
    });
    await page.route(/\/_next\/static\/.*\.js/, async (r) => {
      await espera;
      await r.continue().catch(() => undefined);
    });
    // Cada valor que se ve en el campo, cuadro a cuadro.
    await page.addInitScript(() => {
      window.vistos = [];
      // Dónde queda el cursor justo después de que React repone el texto.
      window.cursores = [];
      const campos = HTMLTextAreaElement.prototype;
      const original = Object.getOwnPropertyDescriptor(campos, "defaultValue")!;
      Object.defineProperty(campos, "defaultValue", {
        ...original,
        set(this: HTMLTextAreaElement, valor: string) {
          original.set!.call(this, valor);
          window.cursores.push(
            `${this.selectionStart}-${this.selectionEnd} ${this.selectionDirection}`,
          );
        },
      });
      const mirar = () => {
        const valor = document.querySelector<HTMLTextAreaElement>("#q")?.value;
        if (valor !== undefined && valor !== window.vistos.at(-1)) {
          window.vistos.push(valor);
        }
        requestAnimationFrame(mirar);
      };
      mirar();
    });
    await page.goto(ruta, { waitUntil: "commit" });
    await expect(campo(page)).toBeVisible();
    return async () => {
      soltar();
      await esperarHidratacion(page, ".caja-q");
      await page.waitForTimeout(300);
    };
  };

  for (const [caso, texto, final] of [
    ["otro texto", "adquisicion", /q=adquisicion/],
    ["nada", "", /pestana=procesos/],
  ] as const) {
    test(`se conserva ${caso} y Enter busca eso`, async ({ page }) => {
      const errores: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errores.push(m.text());
      });
      page.on("pageerror", (e) => errores.push(e.message));
      const cargar = await abrirSinJs(page, "/analisis?q=compra");
      await expect(campo(page)).toHaveValue("compra");
      await campo(page).fill(texto);
      await campo(page).evaluate((nodo: HTMLTextAreaElement) =>
        nodo.setSelectionRange(3, 3),
      );
      await page.evaluate(() => (window.vistos = []));
      await cargar();
      await expect(campo(page)).toHaveValue(texto);
      expect(await page.evaluate(() => window.vistos)).toEqual([texto]);
      expect(await page.evaluate(() => window.cursores[0])).toBe(
        texto === "" ? "0-0 forward" : "3-3 forward",
      );
      await expect(campo(page)).toBeFocused();
      expect(
        await campo(page).evaluate((n: HTMLTextAreaElement) => n.selectionEnd),
      ).toBe(Math.min(3, texto.length));
      expect(errores).toEqual([]);
      await campo(page).press("Enter");
      await expect(page).toHaveURL(final);
      await expect(campo(page)).toHaveValue(texto);
      // Quitar la búsqueda o volver sigue poniendo al día el campo.
      await page.goBack();
      await expect(campo(page)).toHaveValue("compra");
      await page.getByRole("link", { name: "Quitar filtro Palabras" }).click();
      await expect(campo(page)).toHaveValue("");
    });
  }

  test("sin escribir nada queda el texto de la búsqueda, y el cursor donde estaba", async ({
    page,
  }) => {
    const cargar = await abrirSinJs(page, "/analisis?q=guantes+OR+jeringas");
    await campo(page).focus();
    await campo(page).evaluate((nodo: HTMLTextAreaElement) =>
      nodo.setSelectionRange(3, 5, "backward"),
    );
    await cargar();
    await expect(campo(page)).toHaveValue("guantes, jeringas");
    expect(await page.evaluate(() => window.vistos)).toEqual([
      "guantes, jeringas",
    ]);
    expect(
      await campo(page).evaluate((n: HTMLTextAreaElement) => [
        n.selectionStart,
        n.selectionEnd,
        n.selectionDirection,
      ]),
    ).toEqual([3, 5, "backward"]);
    expect(await page.evaluate(() => window.cursores[0])).toBe("3-5 backward");
    // Con otra búsqueda, sin haber escrito, también se pone al día.
    await page.getByRole("link", { name: "Quitar filtro Palabras" }).click();
    await expect(campo(page)).toHaveValue("");
  });
});
