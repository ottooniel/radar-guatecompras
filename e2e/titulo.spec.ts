/**
 * Al cambiar los parámetros de la URL, Next quita el <title> y pone otro igual.
 * Si su anunciador mira en medio, dice en voz alta el h1 (#119). Pasaba a veces:
 * aquí el título llega siempre tarde.
 */
import { expect, test, type Page } from "@playwright/test";
import { esperarHidratacion } from "./hidratacion";

declare global {
  interface Window {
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

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "1440", "no depende del ancho");
  await page.addInitScript(retrasarTitulo);
});

/** En cada respuesta de Next, la fila que trae el <title> llega 300 ms después. */
function retrasarTitulo() {
  window.filas = { retrasadas: 0, entregadas: 0 };
  const pedir = window.fetch;
  window.fetch = async (...args) => {
    const respuesta = await pedir(...args);
    const tipo = respuesta.headers.get("content-type");
    if (respuesta.body === null || !tipo?.includes("text/x-component")) {
      return respuesta;
    }
    let resto = "";
    let fila = "";
    const cuerpo = respuesta.body
      .pipeThrough(new TextDecoderStream())
      .pipeThrough(
        new TransformStream<string, string>({
          transform(trozo, control) {
            resto += trozo;
            const fin = resto.lastIndexOf("\n") + 1;
            const lineas = resto.slice(0, fin);
            resto = resto.slice(fin);
            const hallada = /[0-9a-f]+:\[\["\$","title".*\n/.exec(lineas)?.[0];
            if (hallada !== undefined) {
              fila = hallada;
              window.filas.retrasadas++;
            }
            control.enqueue(lineas.replace(hallada ?? "", ""));
          },
          async flush(control) {
            control.enqueue(resto);
            if (fila !== "") {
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
 * Abre la página y apunta desde ahí el título en cada cambio y todo anuncio.
 * Devuelve cuántos <title> tiene: ir y volver no debe sumar ni dejar otro.
 */
async function abrir(page: Page, ruta: string) {
  await page.goto(ruta);
  await esperarHidratacion(page, ".tabs");
  // Con un clic antes de esto, el <title> del servidor se quedaría (#122).
  await esperarHidratacion(page, "head > title");
  await page.locator("next-route-announcer").waitFor({ state: "attached" });
  await page.evaluate(() => {
    window.registro = { titulos: [], anuncios: [] };
    const todo = { childList: true, subtree: true, characterData: true };
    new MutationObserver(() => {
      window.registro.titulos.push(document.title);
    }).observe(document, todo);
    const nodo = document.querySelector("next-route-announcer")!.shadowRoot!;
    new MutationObserver(() => {
      window.registro.anuncios.push(nodo.textContent);
    }).observe(nodo, todo);
  });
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
async function llegoA(page: Page, { titulo, h1 }: Vista, cuantos: number) {
  await expect(page.locator("h1")).toHaveText(h1);
  await expect.poll(() => titulos(page)).toEqual(Array(cuantos).fill(titulo));
  const { anuncios } = await leerRegistro(page);
  expect(anuncios).toHaveLength(1);
  expect([titulo, h1]).toContain(anuncios[0]);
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

  test(`de ${de.ruta} a una ficha y de vuelta: no queda el título de la lista`, async ({
    page,
  }) => {
    const cuantos = await abrir(page, de.ruta);
    await conTituloTarde(page, () => page.locator(ficha).first().click());
    await expect(page.locator(".migas")).toBeVisible();
    await expect.poll(async () => (await titulos(page)).length).toBe(1);
    await expect(page).not.toHaveTitle(de.titulo);
    // En una ficha, el título y el h1 llegan después que el esqueleto y ese
    // clic no se anuncia (#121). Aquí: que no diga la lista.
    const { anuncios } = await leerRegistro(page);
    expect(anuncios).not.toContain(de.titulo);
    expect(anuncios).not.toContain(de.h1);
    await page.goBack();
    await llegoA(page, de, cuantos);
  });
}

test("el HTML del servidor trae un solo título, y el de compartir no cambia", async ({
  request,
}) => {
  for (const { ruta, titulo } of [ANALISIS, OPORTUNIDADES]) {
    const html = await (await request.get(ruta)).text();
    expect(html.match(/<title.*?<\/title>/g)).toEqual([
      `<title>${titulo}</title>`,
    ]);
    expect(html).toContain(`<meta property="og:title" content="${titulo}"`);
    expect(html).toContain(`<meta name="twitter:title" content="${titulo}"`);
  }
});
