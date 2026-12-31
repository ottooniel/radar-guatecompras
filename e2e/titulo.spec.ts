/**
 * Al cambiar los parámetros de la URL, Next quita el <title> y pone otro igual.
 * Si su anunciador mira en medio, dice en voz alta el h1 (#119). Al abrir una
 * ficha mira antes de que haya título o h1, y calla (#121). Aquí el título
 * llega siempre tarde.
 */
import { expect, test, type Page } from "@playwright/test";
import { crearCliente } from "../packages/etl/src/postgres";
import { urlBase } from "./entorno";
import { esperarHidratacion } from "./hidratacion";

declare global {
  interface Window {
    fichaTarde?: boolean;
    fichaFalla?: boolean;
    filas: { retrasadas: number; entregadas: number };
    registro: { titulos: string[]; anuncios: string[] };
  }
}

const ANALISIS = {
  ruta: "/analisis?pestana=procesos",
  titulo: "Análisis - Radar Guatecompras",
  h1: "Análisis de compras públicas",
};
const OPORTUNIDADES = {
  ruta: "/oportunidades",
  titulo: "Oportunidades - Radar Guatecompras",
  h1: "Concursos abiertos",
};
type Vista = typeof ANALISIS;
/** La de AnuncioDeRuta. */
const REGION = "body > [aria-live]";
const FICHAS = ["/oportunidades/25454005", "/analisis/proceso/29921414"];

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "1440", "no depende del ancho");
  await page.addInitScript(retrasarTitulo);
  await page.addInitScript(apuntar, REGION);
});

/**
 * Apunta el título en cada cambio y todo anuncio de página, desde antes de que
 * cargue: el de Next y el de AnuncioDeRuta. Si hablan los dos, salen dos. Lo
 * dicho con un error en pantalla queda marcado: no es el aviso de una página.
 */
function apuntar(propia: string) {
  window.registro = { titulos: [], anuncios: [] };
  const todo = { childList: true, subtree: true, characterData: true };
  const regiones = new Set<Node>();
  new MutationObserver(() => {
    window.registro.titulos.push(document.title);
    for (const region of [
      document.querySelector("next-route-announcer")?.shadowRoot,
      document.querySelector(propia),
    ]) {
      if (!region || regiones.has(region)) continue;
      regiones.add(region);
      const oir = () => {
        // Vaciar la región no se oye.
        if (region.textContent) {
          const error = document.querySelector(".estado-alerta");
          window.registro.anuncios.push(
            (error ? "con error: " : "") + region.textContent,
          );
        }
      };
      oir();
      new MutationObserver(oir).observe(region, todo);
    }
  }).observe(document, todo);
}

/**
 * En cada respuesta de Next, la fila que trae el <title> llega 300 ms después.
 * Con `fichaTarde`, la que trae la ficha llega 300 ms después de esa: primero
 * se ve el esqueleto, que no tiene h1, como en producción. Si además está
 * `fichaFalla`, la primera vez llega un error en vez de la ficha, y antes que
 * el título.
 */
function retrasarTitulo() {
  window.filas = { retrasadas: 0, entregadas: 0 };
  const pedir = window.fetch;
  window.fetch = async (...args) => {
    const respuesta = await pedir(...args);
    const tipo = respuesta.headers.get("content-type");
    if (respuesta.body === null || !tipo?.includes("text/x-component")) {
      return respuesta;
    }
    const tarde = window.fichaTarde
      ? /[0-9a-f]+:\[(?:\["\$","title"|"\$","div",null,\{"className":"(?:concurso|proc)").*\n/g
      : /[0-9a-f]+:\[\["\$","title".*\n/g;
    let resto = "";
    const filas: string[] = [];
    const cuerpo = respuesta.body
      .pipeThrough(new TextDecoderStream())
      .pipeThrough(
        new TransformStream<string, string>({
          transform(trozo, control) {
            resto += trozo;
            const fin = resto.lastIndexOf("\n") + 1;
            const lineas = resto.slice(0, fin);
            resto = resto.slice(fin);
            const halladas = lineas.match(tarde) ?? [];
            filas.push(...halladas);
            window.filas.retrasadas += halladas.length;
            control.enqueue(lineas.replace(tarde, ""));
          },
          async flush(control) {
            control.enqueue(resto);
            const ficha = filas.findIndex((f) => !f.includes('["$","title"'));
            if (window.fichaFalla && ficha >= 0) {
              window.fichaFalla = false;
              const [fila] = filas.splice(ficha, 1);
              const error = {
                digest: "1",
                env: "Server",
                name: "Error",
                message: "",
                stack: [],
              };
              filas.unshift(fila!.replace(/:.*/, `:E${JSON.stringify(error)}`));
            }
            for (const fila of filas) {
              await new Promise((listo) => setTimeout(listo, 300));
              control.enqueue(fila);
              window.filas.entregadas++;
            }
          },
        }),
      )
      .pipeThrough(new TextEncoderStream());
    // Next lee `url` y `redirected`, que un Response nuevo no trae.
    return Object.defineProperties(new Response(cuerpo, respuesta), {
      url: { value: respuesta.url },
      redirected: { value: respuesta.redirected },
    });
  };
}

/**
 * Abre la página y olvida lo apuntado al cargar. Devuelve cuántos <title>
 * tiene: ir y volver no debe sumar ni dejar otro.
 */
async function abrir(page: Page, ruta: string) {
  await page.goto(ruta);
  await esperarHidratacion(page, ".tabs");
  // Con un clic antes de esto, el <title> del servidor se quedaría (#122).
  await esperarHidratacion(page, "head > title");
  await page.locator("next-route-announcer").waitFor({ state: "attached" });
  await leerRegistro(page);
  return (await titulos(page)).length;
}

/** Lo apuntado desde la última lectura. */
const leerRegistro = (page: Page) =>
  page.evaluate(() => {
    const leido = window.registro;
    window.registro = { titulos: [], anuncios: [] };
    return leido;
  });

/** No se anunció nada, y el título fue en todo momento el de la vista. */
async function sinAviso(page: Page, { titulo }: Vista, paso: string) {
  const { titulos, anuncios } = await leerRegistro(page);
  expect
    .soft({ titulos: titulos.filter((t) => t !== titulo), anuncios }, paso)
    .toEqual({ titulos: [], anuncios: [] });
}

/** Los <title> del documento, sin los de los SVG. */
const titulos = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll("title"))
      .filter((t) => t instanceof HTMLTitleElement)
      .map((t) => t.textContent),
  );

/** Hace el clic y espera a que llegue el título retrasado. */
async function conTituloTarde(page: Page, clic: () => Promise<void>) {
  const antes = await page.evaluate(() => window.filas.retrasadas);
  await clic();
  // Si Next cambia el formato y no hay fila que retrasar, falla aquí: sin el
  // retraso, lo demás no probaría nada.
  await expect
    .poll(() => page.evaluate(() => window.filas.retrasadas))
    .toBeGreaterThan(antes);
  await page.waitForFunction(
    () => window.filas.entregadas === window.filas.retrasadas,
  );
}

const enlace = (nombre: string | RegExp) => (page: Page) =>
  page.getByRole("main").getByRole("link", { name: nombre }).first().click();

for (const [vista, pasos] of [
  [
    ANALISIS,
    [
      ["pestaña Unidad", enlace(/^Por unidad/), /pestana=unidad/],
      ["pestaña Cercanas", enlace(/^Compras cercanas/), /pestana=cercanas/],
      ["ventana de 7 días", enlace(/^Hasta 7 días/), /ventana=7/],
      ["ventana de 0 días", enlace("Mismo día"), /pestana=cercanas$/],
      ["pestaña Procesos", enlace(/^Procesos/), /pestana=procesos$/],
      ["página 2", enlace("Siguiente →"), /pagina=2/],
      ["pestaña Unidad", enlace(/^Por unidad/), /pestana=unidad/],
      [
        "filtro",
        (page: Page) => page.locator("#panel-analisis tbody a").first().click(),
        /unidad=\d+-\d+/,
      ],
    ],
  ],
  [
    OPORTUNIDADES,
    [
      ["pestaña Nuevos", enlace(/^Nuevos/), /vista=nuevas/],
      ["pestaña Abiertos", enlace(/^Abiertos/), /vista=todas/],
      ["filtro", enlace("Cotización"), /modalidad=cotizacion/],
      ["sin filtro", enlace("Todas"), /oportunidades(?!.*modalidad)/],
      [
        "orden",
        async (page: Page) => {
          await page.getByRole("combobox", { name: "Orden" }).click();
          await page.getByRole("option", { name: "Más recientes" }).click();
        },
        /orden=recientes/,
      ],
      ["página 2", enlace("Siguiente →"), /pagina=2/],
      ["pestaña Guardados", enlace(/^Guardados/), /vista=guardadas/],
    ],
  ],
] as const) {
  test(`${vista.ruta}: cambiar lo que se ve no vacía el título ni lo anuncia`, async ({
    page,
  }) => {
    const cuantos = await abrir(page, vista.ruta);
    const enSilencio = async (paso: string) => {
      await expect.poll(async () => (await titulos(page)).length).toBe(cuantos);
      await sinAviso(page, vista, paso);
    };
    // Lo que cambia de un paso al siguiente: pestaña, filtro, orden o página.
    const estado = () =>
      page
        .locator("main [aria-current], main #orden, main .pag-n")
        .allInnerTexts();

    const estados = [await estado()];
    for (const [paso, clic, url] of pasos) {
      await conTituloTarde(page, () => clic(page));
      await expect(page).toHaveURL(url);
      await enSilencio(paso);
      expect(await estado()).not.toEqual(estados.at(-1));
      estados.push(await estado());
    }
    for (const anterior of estados.slice(0, -1).reverse()) {
      await page.goBack();
      await expect.poll(estado).toEqual(anterior);
      await enSilencio(`atrás, a ${anterior.join(", ")}`);
    }
    for (const siguiente of estados.slice(1)) {
      await page.goForward();
      await expect.poll(estado).toEqual(siguiente);
      await enSilencio(`adelante, a ${siguiente.join(", ")}`);
    }
  });
}

/** Se anunció una vez, con el título o el h1 de aquí, y no queda otro título. */
async function llegoA(
  page: Page,
  { titulo, h1 }: Omit<Vista, "ruta">,
  cuantos: number,
) {
  await expect(page.locator("h1")).toHaveText(h1);
  await expect.poll(() => titulos(page)).toEqual(Array(cuantos).fill(titulo));
  // Margen para el anuncio, y para que se vea si hay otro.
  await page.waitForTimeout(300);
  const { anuncios } = await leerRegistro(page);
  expect(anuncios, page.url()).toHaveLength(1);
  expect([titulo, h1]).toContain(anuncios[0]);
  // Ni queda el texto de la página anterior.
  for (const texto of await page.locator(REGION).allTextContents()) {
    expect(["", titulo]).toContain(texto);
  }
}

/** Igual, en una ficha: su título sale de los datos. */
async function llegoAFicha(page: Page, url: RegExp | string) {
  await expect(page).toHaveURL(url);
  await expect(page.locator("h1")).toBeVisible();
  await expect.poll(async () => (await titulos(page)).length).toBe(1);
  const h1 = await page.locator("h1").innerText();
  await llegoA(page, { titulo: await page.title(), h1 }, 1);
}

for (const [de, a, nombre, cambio, ficha] of [
  [ANALISIS, OPORTUNIDADES, "Oportunidades", /^Nuevos/, "table a.pn"],
  [OPORTUNIDADES, ANALISIS, "Análisis", /^Ver todos los procesos/, ".it-t a"],
] as const) {
  test(`de ${de.ruta} a ${a.ruta} y de vuelta: se anuncia cada una`, async ({
    page,
  }) => {
    const cuantos = await abrir(page, de.ruta);
    await conTituloTarde(page, () =>
      page
        .getByRole("banner")
        .getByRole("link", { name: nombre, exact: true })
        .click(),
    );
    await llegoA(page, a, cuantos);
    await page.goBack();
    await llegoA(page, de, cuantos);
    await page.goForward();
    await llegoA(page, a, cuantos);
    // También en la vista a la que se llegó sin recargar.
    await conTituloTarde(page, () => enlace(cambio)(page));
    await sinAviso(page, a, "primer cambio en la vista a la que se llegó");
  });

  for (const fichaTarde of [false, true]) {
    test(`de ${de.ruta} a una ficha y de vuelta${fichaTarde ? ", con esqueleto" : ""}: se anuncia cada una`, async ({
      page,
    }) => {
      await page.addInitScript((tarde) => {
        window.fichaTarde = tarde;
      }, fichaTarde);
      const cuantos = await abrir(page, de.ruta);
      await conTituloTarde(page, () => page.locator(ficha).first().click());
      await llegoAFicha(page, /\/\d+(\?|$)/);
      await expect(page).not.toHaveTitle(de.titulo);
      await page.goBack();
      await llegoA(page, de, cuantos);
      await page.goForward();
      await llegoAFicha(page, /\/\d+(\?|$)/);
    });
  }
}

for (const fichaTarde of [false, true]) {
  test(`de una ficha a otra y de vuelta${fichaTarde ? ", con esqueleto" : ""}: se anuncia cada una`, async ({
    page,
  }) => {
    await page.addInitScript((tarde) => {
      window.fichaTarde = tarde;
    }, fichaTarde);
    await abrir(page, "/oportunidades/25454005#datos");
    const urls = [page.url()];
    for (const [clic, url] of [
      // Las dos fichas de un NOG llevan el mismo título: con Atrás y Adelante
      // Next no ve cambio, y calla.
      [enlace("Ver ficha en Análisis"), /proceso\/25454005$/],
      [enlace("Ver como oportunidad"), /oportunidades\/25454005$/],
      [
        (page: Page) => page.locator(".par a.clamp").first().click(),
        /proceso\/(?!25454005)\d+$/,
      ],
      [
        (page: Page) => page.locator(".cc-l a").first().click(),
        /proceso\/\d+$/,
      ],
    ] as const) {
      await conTituloTarde(page, () => clic(page));
      await expect(page).not.toHaveURL(urls.at(-1)!);
      await llegoAFicha(page, url);
      urls.push(page.url());
    }
    for (const url of urls.slice(0, -1).reverse()) {
      await page.goBack();
      await llegoAFicha(page, url);
    }
    for (const url of urls.slice(1)) {
      await page.goForward();
      await llegoAFicha(page, url);
    }
  });
}

test("si se queda el título de la lista (#122), se anuncia el de la ficha", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.fichaTarde = true;
  });
  await abrir(page, OPORTUNIDADES.ruta);
  // Como al salir apenas carga: nadie quita el <title> que mandó el servidor.
  await page.evaluate(() => {
    const viejo = document.querySelector("head > title");
    const quitar = document.head.removeChild.bind(document.head);
    document.head.removeChild = <T extends Node>(nodo: T) =>
      nodo === (viejo as Node | null) ? nodo : quitar(nodo);
  });
  await conTituloTarde(page, () => page.locator(".it-t a").first().click());
  await expect(page.locator("h1")).toBeVisible();
  await page.waitForTimeout(300);
  expect(await titulos(page)).toContain(OPORTUNIDADES.titulo);
  const { anuncios } = await leerRegistro(page);
  expect(anuncios).toEqual([await page.title()]);
  expect(anuncios).not.toContain(OPORTUNIDADES.titulo);
});

test("salir de una ficha antes de que llegue su título no la anuncia", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.fichaTarde = true;
  });
  const cuantos = await abrir(page, OPORTUNIDADES.ruta);
  await page.locator(".it-t a").first().click();
  await expect(page.locator(".sk-carga")).toBeVisible();
  await page.goBack();
  await page.waitForFunction(
    () => window.filas.entregadas === window.filas.retrasadas,
  );
  await llegoA(page, OPORTUNIDADES, cuantos);
});

test("si la ficha falla, se anuncia cuando el reintento la abre", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.fichaTarde = window.fichaFalla = true;
  });
  await abrir(page, OPORTUNIDADES.ruta);
  await conTituloTarde(page, () => page.locator(".it-t a").first().click());
  await expect(page).toHaveTitle(/^(?!Oportunidades).+ - Radar Guatecompras$/);
  await expect(page.locator(".estado-alerta")).toBeVisible();
  await expect(page.locator(".estado-alerta")).toBeHidden();
  // Uno desde el clic, y no mientras se veía el error.
  await llegoAFicha(page, /\/\d+(\?|$)/);
});

/** Ya cargó, y no anunció nada desde el principio. */
async function cargoCallada(page: Page) {
  await expect(page).toHaveTitle(/ - Radar Guatecompras$/);
  await page.locator("next-route-announcer").waitFor({ state: "attached" });
  // Margen para el anuncio.
  await page.waitForTimeout(300);
  expect((await leerRegistro(page)).anuncios, page.url()).toEqual([]);
}

test("cargar o recargar una ficha no anuncia nada", async ({ page }) => {
  for (const ruta of FICHAS) {
    await page.goto(ruta);
    await cargoCallada(page);
    await page.reload();
    await cargoCallada(page);
  }
});

test("tampoco si el título llega con la página ya hidratada", async ({
  page,
}) => {
  const db = crearCliente(urlBase());
  await db.connect();
  try {
    for (const cargar of [
      () => page.goto(FICHAS[1]!, { waitUntil: "commit" }),
      () => page.reload({ waitUntil: "commit" }),
    ]) {
      // El título del proceso espera a esta tabla; el esqueleto, no.
      await db.query("BEGIN");
      await db.query("LOCK TABLE bids IN ACCESS EXCLUSIVE MODE");
      await cargar();
      await page.locator("next-route-announcer").waitFor({ state: "attached" });
      await expect(page).toHaveTitle("");
      await db.query("COMMIT");
      await cargoCallada(page);
    }
  } finally {
    await db.end();
  }
});

test("el HTML del servidor trae un solo título, y el de compartir no cambia", async ({
  request,
}) => {
  for (const { ruta, titulo } of [ANALISIS, OPORTUNIDADES]) {
    const html = await (await request.get(ruta)).text();
    expect(html.match(/<title.*?<\/title>/gs)).toEqual([
      `<title>${titulo}</title>`,
    ]);
    expect(html).toContain(`<meta property="og:title" content="${titulo}"`);
    expect(html).toContain(`<meta name="twitter:title" content="${titulo}"`);
  }
  for (const ruta of FICHAS) {
    const html = await (await request.get(ruta)).text();
    // Los SVG de la página también llevan <title>.
    const sinSvg = html.replace(/<svg.*?<\/svg>/gs, "");
    expect(sinSvg.match(/<title.*?<\/title>/gs)).toEqual([
      expect.stringMatching(/ - Radar Guatecompras<\/title>$/),
    ]);
  }
});
