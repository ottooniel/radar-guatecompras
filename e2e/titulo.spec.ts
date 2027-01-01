/**
 * Al cambiar los parámetros de la URL, Next quita el <title> y pone otro igual.
 * Si su anunciador mira en medio, dice en voz alta el h1 (#119). Al abrir una
 * ficha mira antes de que haya título o h1, y calla (#121). Aquí el título
 * llega siempre tarde. Y si la página falla y el reintento la abre, tampoco
 * vuelve a mirar (#127): esas pruebas cortan de verdad la base.
 */
import { expect, test, type Page } from "@playwright/test";
import { crearCliente } from "../packages/etl/src/postgres";
import { urlBase } from "./entorno";
import { esperarHidratacion } from "./hidratacion";

interface Registro {
  titulos: string[];
  anuncios: string[];
  /** El título y el h1 al decir cada anuncio: después el h1 puede cortarse. */
  vistos: string[][];
  /** Los anuncios dichos sin un h1 a la vista. */
  ocultos: string[];
}

declare global {
  interface Window {
    fichaTarde?: boolean;
    fichaFalla?: boolean | "tarde";
    huerfano?: boolean;
    filas: { retrasadas: number; entregadas: number };
    registro: Registro;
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
  window.registro = { titulos: [], anuncios: [], vistos: [], ocultos: [] };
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
          window.registro.vistos.push([
            document.title,
            document.querySelector("h1")?.textContent ?? "sin h1",
          ]);
          if (!document.querySelector("h1")?.checkVisibility()) {
            window.registro.ocultos.push(region.textContent);
          }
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
 * el título; con "tarde", 300 ms después de él.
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
              const alFinal = window.fichaFalla === "tarde";
              window.fichaFalla = false;
              const [fila] = filas.splice(ficha, 1);
              const error = {
                digest: "1",
                env: "Server",
                name: "Error",
                message: "",
                stack: [],
              };
              filas.splice(
                alFinal ? filas.length : 0,
                0,
                fila!.replace(/:.*/, `:E${JSON.stringify(error)}`),
              );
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
  // Con un clic antes de esto se probaría otro caso: el de #122.
  await esperarHidratacion(page, "head > title");
  await page.locator("next-route-announcer").waitFor({ state: "attached" });
  await leerRegistro(page);
  return (await titulos(page)).length;
}

/** Lo apuntado desde la última lectura. */
const leerRegistro = (page: Page) =>
  page.evaluate(() => {
    const leido = window.registro;
    window.registro = { titulos: [], anuncios: [], vistos: [], ocultos: [] };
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

for (const [de, a] of [
  ["/", OPORTUNIDADES],
  ["/analisis", OPORTUNIDADES],
  [FICHAS[0]!, { ...ANALISIS, ruta: "/analisis" }],
  // Su título llega por transmisión y queda en <body>, no en <head>.
  [FICHAS[1]!, OPORTUNIDADES],
] as const) {
  test(`salir de ${de} apenas carga no deja su título (#122)`, async ({
    page,
  }) => {
    const errores: string[] = [];
    page.on("pageerror", (error) => errores.push(error.message));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    // El clic, en cuanto el menú responde: React todavía no tiene el <title>.
    await page.addInitScript((destino) => {
      const clic = () => {
        if (document.querySelector("next-route-announcer") === null) {
          requestAnimationFrame(clic);
          return;
        }
        const titulo = document.querySelector("title");
        window.huerfano = !Object.keys(titulo ?? {}).some((clave) =>
          clave.startsWith("__reactFiber"),
        );
        document
          .querySelector<HTMLElement>(`header a[href="${destino}"]`)!
          .click();
      };
      clic();
    }, a.ruta);
    await page.goto(de);
    await page.waitForURL(`**${a.ruta}`);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    // Si React ya lo tenía, lo demás no probaría nada.
    expect(await page.evaluate(() => window.huerfano)).toBe(true);
    await expect(page.locator("h1")).toBeVisible();
    await expect
      .poll(async () => new Set(await titulos(page)))
      .toEqual(new Set([a.titulo]));

    // React sigue limpiando los suyos sin tropezar con el que se quitó.
    await page.locator('footer a[href="/privacidad"]').click();
    await expect(page.locator("h1")).toHaveText("Privacidad");
    await expect
      .poll(() => titulos(page))
      .toEqual(["Privacidad - Radar Guatecompras"]);
    await page.waitForTimeout(300);
    const { anuncios } = await leerRegistro(page);
    expect(anuncios.at(-1)).toMatch(/^Privacidad/);
    await page.goBack();
    await expect
      .poll(async () => new Set(await titulos(page)))
      .toEqual(new Set([a.titulo]));
    expect(errores).toEqual([]);
  });
}

test("si el título llega cuando ya se salió, tampoco se queda (#122)", async ({
  page,
}) => {
  const [titulo, resto] = [crearCliente(urlBase()), crearCliente(urlBase())];
  await Promise.all([titulo.connect(), resto.connect()]);
  try {
    // El título espera a la primera tabla; lo que falta de la ficha, a la otra.
    await titulo.query("BEGIN; LOCK TABLE bids IN ACCESS EXCLUSIVE MODE");
    await resto.query(
      "BEGIN; LOCK TABLE compras_cercanas IN ACCESS EXCLUSIVE MODE",
    );
    await page.goto(FICHAS[1]!, { waitUntil: "commit" });
    await page.locator("next-route-announcer").waitFor({ state: "attached" });
    await page.locator('footer a[href="/privacidad"]').click();
    await expect(page.locator("h1")).toHaveText("Privacidad");
    const soloPrivacidad = async () =>
      expect(await titulos(page)).toEqual(["Privacidad - Radar Guatecompras"]);

    await titulo.query("COMMIT");
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => document.readyState)).toBe("loading");
    await soloPrivacidad();

    await resto.query("COMMIT");
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(300);
    await soloPrivacidad();
    expect((await leerRegistro(page)).anuncios).toEqual([
      expect.stringMatching(/^Privacidad/),
    ]);
  } finally {
    await Promise.all([titulo.end(), resto.end()]);
  }
});

/** Se dijo una vez, con el h1 a la vista, y lo que dice es el título. */
async function dichaALaVista(page: Page) {
  await expect
    .poll(() => page.evaluate(() => window.registro.anuncios.length))
    .toBeGreaterThan(0);
  // Margen para que se vea si hay otro.
  await page.waitForTimeout(500);
  await expect(page.locator("h1")).toBeVisible();
  const { anuncios, ocultos } = await leerRegistro(page);
  expect(anuncios).toEqual([await page.title()]);
  expect(ocultos).toEqual([]);
}

test("al volver con Atrás a una ficha que aún carga, se anuncia ya a la vista (#141)", async ({
  page,
}) => {
  const db = crearCliente(urlBase());
  await db.connect();
  try {
    await db.query("BEGIN; LOCK TABLE bids IN ACCESS EXCLUSIVE MODE");
    await page.goto(FICHAS[1]!, { waitUntil: "commit" });
    await expect(page.locator(".sk-carga")).toBeVisible();
    await page.locator("next-route-announcer").waitFor({ state: "attached" });
    await page.locator('footer a[href="/privacidad"]').click();
    await expect(page.locator("h1")).toHaveText("Privacidad");
    await page.waitForTimeout(300);
    // La carga directa sigue abierta: no hay «load» que esperar.
    await page.goBack({ waitUntil: "commit" });
    await expect(page.locator(".sk-carga")).toBeVisible();
    await leerRegistro(page);
    await db.query("COMMIT");
    await dichaALaVista(page);
  } finally {
    await db.end();
  }
});

test("si la ficha se oculta en la pausa, se anuncia cuando vuelve a verse (#141)", async ({
  page,
}) => {
  // Con esqueleto habla AnuncioDeRuta, y no Next.
  await page.addInitScript(() => {
    window.fichaTarde = true;
  });
  await abrir(page, OPORTUNIDADES.ruta);
  await page.evaluate(() => {
    const vigia = new MutationObserver(() => {
      const h1 = document.querySelector<HTMLElement>(".concurso h1");
      if (h1 === null || !document.querySelector("head > title")) return;
      vigia.disconnect();
      // Como React al ocultar lo que ya se veía: sin quitarlo.
      setTimeout(() => (h1.style.display = "none"), 50);
      setTimeout(() => (h1.style.display = ""), 600);
    });
    vigia.observe(document, { childList: true, subtree: true });
  });
  await page.locator(".it-t a").first().click();
  await dichaALaVista(page);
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

test("si el título llega antes que el error, no se anuncia la ficha", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.fichaTarde = true;
    window.fichaFalla = "tarde";
  });
  await abrir(page, OPORTUNIDADES.ruta);
  await conTituloTarde(page, () => page.locator(".it-t a").first().click());
  await fallo(page, "con el esqueleto");
  await abrio(page);
});

/** Tablas de las cuatro vistas; sin ellas, el NOG todavía existe. */
const TABLAS = ["bids", "awards", "items"];

/** Lo que usan las pruebas de #127 para cortar y devolver la base. */
async function conBase(
  prueba: (base: {
    cortar: () => Promise<unknown>;
    volver: () => Promise<unknown>;
    esperar: () => Promise<unknown>;
    seguir: () => Promise<unknown>;
  }) => Promise<void>,
) {
  const db = crearCliente(urlBase());
  await db.connect();
  const cambiar = (de: string, a: string) =>
    db.query(
      TABLAS.map(
        (t) => `ALTER TABLE IF EXISTS ${t + de} RENAME TO ${t + a}`,
      ).join(";"),
    );
  try {
    await prueba({
      cortar: () => cambiar("", "_cortada"),
      volver: () => cambiar("_cortada", ""),
      esperar: () =>
        db.query("BEGIN; LOCK TABLE items IN ACCESS EXCLUSIVE MODE"),
      seguir: () => db.query("COMMIT"),
    });
  } finally {
    await db.query("ROLLBACK");
    await cambiar("_cortada", "");
    await db.end();
  }
}

const elError = (page: Page) => page.locator(".estado-alerta");
const reintentar = (page: Page) =>
  page.getByRole("button", { name: "Reintentar" });

/** Desde aquí, cada respuesta se entrega un segundo después. */
const tardar = (page: Page) =>
  page.evaluate(() => {
    const pedir = window.fetch;
    window.fetch = async (...args) => {
      const respuesta = await pedir(...args);
      await new Promise((listo) => setTimeout(listo, 1000));
      return respuesta;
    };
  });

/** Lo oído al ver el error: nada que suene a que la página abrió. */
async function fallo(page: Page, paso: string, antes = false) {
  await expect(elError(page)).toBeVisible();
  await page.waitForTimeout(400);
  const { anuncios } = await leerRegistro(page);
  expect(
    anuncios.filter(
      (a) =>
        a !== "con error: Radar tardó en responder" &&
        !(antes && a === OPORTUNIDADES.titulo),
    ),
    paso,
  ).toEqual([]);
}

/** Abrió: se dijo su título una vez, y con la página ya a la vista. */
async function abrio(page: Page) {
  await expect(elError(page)).toBeHidden();
  await expect(page.locator("h1")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.registro.anuncios.length))
    .toBeGreaterThan(0);
  // Margen para que se vea si hay otro.
  await page.waitForTimeout(500);
  const { anuncios, vistos } = await leerRegistro(page);
  expect(anuncios, page.url()).toHaveLength(1);
  expect(vistos[0]).not.toContain("sin h1");
  // Next lee el h1 un poco antes de decirlo: pudo perder el punto final.
  const sinPunto = (texto: string) => texto.replace(/\.$/, "");
  expect(vistos[0]!.map(sinPunto)).toContain(sinPunto(anuncios[0]!));
}

for (const [nombre, de, clic] of [
  ["un concurso", OPORTUNIDADES.ruta, ".it-t a"],
  ["un proceso", ANALISIS.ruta, "table a.pn"],
  ["Oportunidades", ANALISIS.ruta, 'header a[href="/oportunidades"]'],
  ["un filtro de Oportunidades", OPORTUNIDADES.ruta, 'a[href*="vista=nuevas"]'],
  ["un filtro de Análisis", ANALISIS.ruta, 'a[href*="pestana=unidad"]'],
] as const) {
  test(`si falla ${nombre}, el reintento solo se anuncia cuando abre`, async ({
    page,
  }) => {
    await conBase(async ({ cortar, volver }) => {
      await abrir(page, de);
      await cortar();
      await page.locator(clic).first().click();
      await expect(elError(page)).toBeVisible();
      await expect(reintentar(page)).toBeVisible();
      // Oportunidades pudo decirse con el esqueleto, antes de que fallara.
      await fallo(page, "primer fallo", nombre === "Oportunidades");

      // Vuelve a fallar: el botón conserva el foco.
      await reintentar(page).focus();
      await page.keyboard.press("Enter");
      await expect(reintentar(page)).toBeHidden();
      await fallo(page, "segundo fallo");
      await expect(reintentar(page)).toBeFocused();

      await volver();
      await page.keyboard.press("Enter");
      await abrio(page);
    });
  });

  test(`si falla ${nombre} y el reintento automático lo abre, se anuncia`, async ({
    page,
  }) => {
    await conBase(async ({ cortar, volver }) => {
      await abrir(page, de);
      await cortar();
      await page.locator(clic).first().click();
      await expect(elError(page)).toBeVisible();
      await volver();
      await page.waitForTimeout(400);
      await leerRegistro(page);
      await abrio(page);
    });
  });
}

for (const ruta of [...FICHAS, OPORTUNIDADES.ruta, ANALISIS.ruta]) {
  test(`si falla la carga directa de ${ruta} y el reintento la abre, se anuncia`, async ({
    page,
  }) => {
    await conBase(async ({ cortar, volver }) => {
      await cortar();
      await page.goto(ruta);
      await fallo(page, "al cargar");
      await volver();
      await abrio(page);
    });
  });
}

test("si se sale con Atrás durante el reintento, el botón ya no toma el foco", async ({
  page,
}) => {
  const fallar = () => {
    window.fichaTarde = true;
    window.fichaFalla = "tarde";
  };
  await page.addInitScript(fallar);
  await abrir(page, OPORTUNIDADES.ruta);
  await page.locator(".it-t a").first().click();
  await expect(elError(page)).toBeVisible();
  await page.evaluate(fallar);
  await expect(reintentar(page)).toBeVisible();
  await page.evaluate(fallar);
  await reintentar(page).click();
  await expect(page.locator(".sk-carga")).toBeVisible();
  await page.goBack();
  await expect(page.locator("h1")).toHaveText(OPORTUNIDADES.h1);
  await page.waitForFunction(
    () => window.filas.entregadas === window.filas.retrasadas,
  );
  await page.goForward();
  // Falló hace menos de 30 s: sale el botón, y no se pulsó en esta visita.
  await expect(reintentar(page)).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.locator("body")).toBeFocused();
});

test("salir durante el reintento no anuncia la ficha que se dejó", async ({
  page,
}) => {
  await conBase(async ({ cortar, volver, esperar, seguir }) => {
    await abrir(page, OPORTUNIDADES.ruta);
    await cortar();
    await page.locator(".it-t a").first().click();
    await expect(elError(page)).toBeVisible();
    await volver();
    await esperar();
    await expect(page.locator(".sk-carga")).toBeVisible();
    await leerRegistro(page);
    await page.locator('footer a[href="/privacidad"]').click();
    await expect(page).toHaveURL(/privacidad$/);
    await seguir();
    await expect(page.locator("h1")).toHaveText("Privacidad");
    await page.waitForTimeout(800);
    const { anuncios } = await leerRegistro(page);
    expect(anuncios).toEqual([expect.stringMatching(/^Privacidad/)]);
  });
});

test("si vuelve a fallar, «Reintentar» no quita el foco de otro control", async ({
  page,
}) => {
  await conBase(async ({ cortar }) => {
    await cortar();
    await page.goto(OPORTUNIDADES.ruta);
    await expect(reintentar(page)).toBeVisible();
    // El primer fallo no se pulsó: el foco sigue donde estaba.
    await expect(page.locator("body")).toBeFocused();
    await tardar(page);
    await reintentar(page).click();
    await expect(reintentar(page)).toBeHidden();
    const otro = page.locator('footer a[href="/privacidad"]');
    await otro.focus();
    await expect(reintentar(page)).toBeVisible();
    await expect(reintentar(page)).not.toBeFocused();
  });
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
