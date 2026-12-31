import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { firmar } from "../packages/core/src/tokens";
import { crearCliente } from "../packages/etl/src/postgres";
import { SECRETO, urlBase } from "./entorno";
import { esperarHidratacion } from "./hidratacion";

declare global {
  interface Window {
    dichos: { de: "lista" | "otra" | "Next"; texto: string }[];
  }
}

const BUSQUEDA = "/oportunidades?q=mejoramiento%2C+vitamina%2C+supervision";
const SIN_RESULTADOS = "/oportunidades?q=cloro+supervision&modalidad=subasta";

const titulos = (page: Page) => page.locator(".it-t a");
/** Las pestañas son enlaces de navegación (aria-current), no role="tab". */
const pestana = (page: Page, nombre: RegExp) =>
  page
    .getByRole("navigation", { name: "Qué concursos ver" })
    .getByRole("link", { name: nombre });

/** Las cuentas de «Guardadas» salen al hidratar: ya se puede interactuar. */
async function abrir(page: Page, ruta: string): Promise<void> {
  await page.goto(ruta);
  await expect(pestana(page, /Guardados\s*\d+/)).toBeVisible();
}

for (const [nombre, ruta] of [
  ["inicio", "/oportunidades"],
  ["busqueda", BUSQUEDA],
  ["sin-resultados", SIN_RESULTADOS],
  ["guardadas", "/oportunidades?vista=guardadas"],
  ["error", "/oportunidades?vista=otra"],
] as const) {
  test(`${nombre}: sin desplazamiento horizontal`, async ({ page }, info) => {
    await page.goto(ruta);
    await expect(page.locator("h1")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const { scroll, cliente } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      cliente: document.documentElement.clientWidth,
    }));
    expect(scroll).toBeLessThanOrEqual(cliente);
    await page.screenshot({
      path: `e2e/resultados/capturas/${nombre}-${info.project.name}.png`,
      fullPage: true,
      // El indicador de `next dev` no es parte de la página.
      style: "nextjs-portal { display: none }",
    });
  });
}

test("cada título, pestaña y Guardar mide 44 px o más de alto", async ({
  page,
}) => {
  await abrir(page, "/oportunidades");
  // v4.2: las 20 compras casi iguales de la 13-2 van en una sola fila.
  // La interfaz pagina de 10 en 10.
  await expect(page.locator("li.grp")).toHaveCount(1);
  expect(await titulos(page).count()).toBeGreaterThan(0);
  expect(await titulos(page).count()).toBeLessThanOrEqual(10);
  for (const objetivo of await page
    .locator(".tab, .it .btn, .grp .btn, .pag .lnk")
    .all()) {
    const caja = await objetivo.boundingBox();
    expect(caja?.height).toBeGreaterThanOrEqual(44);
  }
  // v6.2: el título es el único enlace, pero su área (::after) cubre toda la
  // columna del concurso; el clic en cualquier parte de ella abre el detalle.
  for (const titulo of await titulos(page).all()) {
    const area = await titulo.evaluate((a) => {
      const columna = a.parentElement!.parentElement!;
      columna.scrollIntoView({ block: "center" });
      const r = columna.getBoundingClientRect();
      const encima = document.elementFromPoint(r.left + 4, r.bottom - 4);
      return { alto: r.height, abre: encima === a };
    });
    expect(area.alto).toBeGreaterThanOrEqual(44);
    expect(area.abre).toBe(true);
  }
});

test("con búsqueda: abre en Abiertos, cuenta lo que se busca y separa por relevancia", async ({
  page,
}) => {
  await abrir(page, BUSQUEDA);
  await expect(pestana(page, /^Abiertos/)).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByLabel("Producto, servicio o NOG")).toHaveValue(
    "mejoramiento, vitamina, supervision",
  );
  await expect(page.locator(".cuenta")).toContainText(
    "con «mejoramiento», «vitamina» o «supervision» en todo el país",
  );
  await expect(page.getByText("coincide por significado")).toHaveCount(0);
  await expect(page.locator(".stamp").first()).toContainText("Datos al 24 nov");
  // Con «Más relevantes», primero las que tienen la palabra en el título.
  await expect(page.getByRole("combobox", { name: "Orden" })).toContainText(
    "Más relevantes",
  );
  const enTitulo = await page
    .locator("ol.items")
    .first()
    .locator(".it-t a")
    .allInnerTexts();
  expect(enTitulo.length).toBeGreaterThan(0);
  for (const t of enTitulo) {
    expect(t).toMatch(/mejoramiento|vitamina|supervisi[oó]n/iu);
  }
  // Nuevos: solo las publicadas desde ayer.
  await pestana(page, /^Nuevos/).click();
  await expect(page).toHaveURL(/vista=nuevas/);
  await expect(titulos(page)).toHaveCount(4);
});

test("un verbo sin producto no deja la bandeja sin filtro", async ({
  page,
}) => {
  for (const q of ["vendo", "vendemos", "ofrecemos"]) {
    await abrir(page, "/oportunidades?q=" + q);
    await expect(page.getByLabel("Producto, servicio o NOG")).toHaveValue(q);
    await expect(
      page.getByText("No hay concursos abiertos con esta búsqueda."),
    ).toBeVisible();
    await expect(titulos(page)).toHaveCount(0);
  }
  await abrir(page, "/oportunidades");
  await expect(titulos(page).first()).toBeVisible();
});

test("el resumen y las listas muestran solo las alternativas buscables", async ({
  page,
}) => {
  await abrir(page, "/oportunidades?q=mejoramiento%2C+de");
  await expect(page.getByLabel("Producto, servicio o NOG")).toHaveValue(
    "mejoramiento, de",
  );
  await expect(page.locator(".cuenta")).toContainText(
    "con «mejoramiento» en todo el país",
  );
  await expect(page.locator("ol.items").first()).toHaveAttribute(
    "aria-label",
    "Concursos con «mejoramiento» en el título",
  );
  await abrir(page, "/oportunidades?q=de%2C+la");
  await expect(
    page.getByText(/no tiene palabras que se puedan buscar/),
  ).toBeVisible();
  await expect(titulos(page)).toHaveCount(0);
});

test("una frase pide todas sus palabras, la coma separa alternativas y la alerta sale igual", async ({
  page,
}) => {
  for (const [q, abiertos, etiquetas] of [
    ["mejoramiento, calle", "5", ["mejoramiento", "calle"]],
    ["mejoramiento y/o calle", "5", ["mejoramiento", "calle"]],
    ["mejoramiento de calle", "2", ["mejoramiento de calle"]],
  ] as const) {
    await abrir(page, `/oportunidades?q=${encodeURIComponent(q)}`);
    await expect(pestana(page, /^Abiertos/).locator(".n")).toHaveText(abiertos);
    await page.getByRole("link", { name: "Crear alerta por correo" }).click();
    await esperarHidratacion(page, "form.frm");
    await expect(
      page
        .getByRole("list", { name: "Palabras de lo que vendes" })
        .getByRole("listitem"),
    ).toHaveText([...etiquetas]);
    // Con las mismas modalidades, el mismo total que la bandeja.
    await expect(page.locator(".pv-n b")).toHaveText(abiertos);
  }
});

test("la bandeja y la alerta conservan especificaciones y separan la alternativa", async ({
  page,
}) => {
  // «mejoramiento» tiene compras abiertas en el fixture y permite ver el resumen.
  for (const frase of [
    "sangre O para transfusión",
    "compra de anillos O de caucho",
    "guantes talla S o M de nitrilo",
  ]) {
    const q = frase + ", mejoramiento";
    await abrir(page, "/oportunidades?q=" + encodeURIComponent(q));
    await expect(page.locator(".cuenta")).toContainText(
      `«${frase}» o «mejoramiento»`,
    );
    await page.getByRole("link", { name: "Crear alerta por correo" }).click();
    await esperarHidratacion(page, "form.frm");
    await expect(
      page
        .getByRole("list", { name: "Palabras de lo que vendes" })
        .getByRole("listitem"),
    ).toHaveText([frase, "mejoramiento"]);
  }
});

test("con «o» y sin resultados, un enlace busca cualquiera de los productos", async ({
  page,
}) => {
  await abrir(page, "/oportunidades?q=cloro+o+supervision");
  await page
    .getByRole("link", {
      name: "Buscar cualquiera de estas palabras: cloro, supervision",
    })
    .click();
  await expect(page.locator(".cuenta")).toHaveText(
    "20 concursos abiertos con «cloro» o «supervision» en todo el país.",
  );
});

test("ampliar conserva la exclusión sin aplicar y usa la consulta del enlace", async ({
  page,
}) => {
  await abrir(page, "/oportunidades?q=cloro+supervision&orden=recientes");
  const filtros = page.locator(".boton-filtros");
  if (await filtros.isVisible()) await filtros.click();
  const mas = page.locator(".mas summary");
  await mas.click();
  const excluir = page.getByLabel(/Sin estas palabras/);
  await excluir.fill("supervision");
  await mas.click();
  if (await filtros.isVisible()) await filtros.click();
  await page
    .getByRole("link", {
      name: "Buscar cualquiera de estas palabras: cloro, supervision",
    })
    .click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("q") === "cloro, supervision" &&
      url.searchParams.get("excluir") === "supervision" &&
      url.searchParams.get("orden") === "recientes" &&
      !url.searchParams.has("grupo") &&
      !url.searchParams.has("pagina"),
  );
  await expect(excluir).toHaveValue("supervision");
  await expect(page.getByLabel("Producto, servicio o NOG")).toHaveValue(
    "cloro, supervision",
  );
});

test("una frase sin resultados ofrece buscar cualquiera de sus palabras", async ({
  page,
}) => {
  await abrir(page, "/oportunidades?q=cloro+supervision&orden=recientes");
  await expect(
    page.getByText("No hay concursos abiertos con esta búsqueda."),
  ).toBeVisible();
  const ampliar = page.getByRole("link", {
    name: "Buscar cualquiera de estas palabras: cloro, supervision",
  });
  expect((await ampliar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await ampliar.click();
  await expect(page).toHaveURL(
    /\?q=cloro%2C\+supervision&vista=todas&orden=recientes$/,
  );
  await expect(page.locator(".cuenta")).toHaveText(
    "20 concursos abiertos con «cloro» o «supervision» en todo el país.",
  );
  await expect(page.getByLabel("Producto, servicio o NOG")).toHaveValue(
    "cloro, supervision",
  );
});

test("las pestañas son navegación: Tab las recorre y Enter navega", async ({
  page,
}) => {
  await abrir(page, `${BUSQUEDA}&vista=nuevas`);
  const tira = page.getByRole("navigation", { name: "Qué concursos ver" });
  const nuevas = pestana(page, /^Nuevos/);
  const todas = pestana(page, /^Abiertos/);
  const guardadas = pestana(page, /^Guardados/);
  // Sin el patrón de pestañas de ARIA.
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByRole("tablist")).toHaveCount(0);
  await expect(page.getByRole("tabpanel")).toHaveCount(0);
  await expect(tira.getByRole("link")).toHaveCount(3);
  await expect(nuevas).toHaveAttribute("aria-current", "page");
  await expect(tira.locator("[aria-current]")).toHaveCount(1);
  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press("Tab");
    if (await nuevas.evaluate((el) => el === document.activeElement)) {
      break;
    }
  }
  await expect(nuevas).toBeFocused();
  // Las flechas ya no navegan: Tab pasa a la siguiente.
  await page.keyboard.press("ArrowRight");
  await expect(nuevas).toBeFocused();
  await expect(page).not.toHaveURL(/vista=todas/);
  await page.keyboard.press("Shift+Tab");
  await expect(todas).toBeFocused();
  for (const [propiedad, valor] of [
    ["outline-style", "solid"],
    ["outline-width", "3px"],
    ["outline-color", "rgb(11, 93, 77)"],
  ] as const) {
    await expect(todas).toHaveCSS(propiedad, valor);
  }
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=mejoramiento.*vista=todas/);
  await expect(todas).toHaveAttribute("aria-current", "page");
  await expect(nuevas).not.toHaveAttribute("aria-current", /.*/);
  await page.keyboard.press("Tab");
  await expect(nuevas).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(guardadas).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(guardadas).toHaveAttribute("aria-current", "page");
  await expect(
    page.locator("#panel-compras").getByText("Todavía no guardas concursos."),
  ).toBeVisible();
  // La activa conserva su estilo (mismo que en tokens.css).
  await expect(guardadas).toHaveCSS("font-weight", "600");
  await expect(nuevas).toHaveCSS("font-weight", "500");
  await page.keyboard.press("Tab");
  // El foco también se ve fuera de las pestañas.
  const siguiente = page.locator(":focus");
  await expect(siguiente).toHaveCSS("outline-width", "3px");
});

test("cada fila: título, quién compra, modalidad y NOG, y el monto típico aparte", async ({
  page,
}) => {
  await abrir(page, BUSQUEDA);
  const fila = page.locator("li.it").first();
  await expect(fila.locator(".it-q")).toBeVisible();
  await expect(fila.locator(".it-meta")).toContainText(/NOG \d+/);
  await expect(fila.locator(".it-dat")).not.toBeEmpty();
  // La explicación del monto va una sola vez, al final.
  await expect(page.locator("#como")).toHaveCount(1);
  await expect(page.locator("#como")).toContainText("dónde quedó la mitad");
  const ancho = page.viewportSize()?.width ?? 0;
  const [main, dat] = await Promise.all([
    fila.locator(".it-main").boundingBox(),
    fila.locator(".it-dat").boundingBox(),
  ]);
  if (ancho >= 720) {
    expect(dat!.x).toBeGreaterThan(main!.x + main!.width - 1);
  } else {
    expect(dat!.y).toBeGreaterThanOrEqual(main!.y + main!.height - 1);
  }
});

test("en celular la modalidad va junto al NOG, una sola vez", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "en celular");
  for (const { width, ancha } of [
    { width: 320, ancha: false },
    // Cada equipo dibuja la letra distinto: con 120 px también debe caber.
    { width: 320, ancha: true },
    { width: 390, ancha: false },
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await abrir(page, "/oportunidades");
    if (ancha)
      await page.addStyleTag({
        content: ".it-pie .mod { min-width: 120px !important }",
      });
    await page.evaluate(() => document.fonts.ready);
    const filas = await page.locator("li.it").all();
    expect(filas.length).toBeGreaterThan(0);
    for (const fila of filas) {
      const modalidad = await fila.locator(".mod").innerText();
      const [nog, mod, pie, guardar] = await Promise.all([
        fila.locator(".nog").boundingBox(),
        fila.locator(".mod").boundingBox(),
        fila.locator(".it-pie").boundingBox(),
        fila.locator(".it-sv .btn").boundingBox(),
      ]);
      if (ancha) expect(mod!.width).toBeGreaterThanOrEqual(120);
      expect(mod!.x).toBeGreaterThan(nog!.x + nog!.width);
      expect(
        Math.abs(mod!.y + mod!.height / 2 - (nog!.y + nog!.height / 2)),
      ).toBeLessThan(3);
      // El pie usa todo el ancho de la fila porque queda debajo de Guardar.
      expect(pie!.y).toBeGreaterThanOrEqual(guardar!.y + guardar!.height);
      // Lo que oye un lector de pantalla: sin duplicados ocultos.
      const accesible = await fila.locator(".it-pie").ariaSnapshot();
      expect(accesible.split(modalidad)).toHaveLength(2);
      expect(await fila.locator(".it-pie").textContent()).toContain(modalidad);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});

test("las filas se separan con una línea y la cabecera con otra más fuerte", async ({
  page,
}, info) => {
  await abrir(page, "/oportunidades");
  const segunda = page.locator("li.it").nth(1);
  await expect(segunda).toHaveCSS(
    "border-bottom",
    "1px solid rgb(201, 205, 200)",
  );
  await expect(segunda).toHaveCSS("border-top-width", "0px");
  const cabecera = page.locator(".colh");
  if (info.project.name === "390") {
    await expect(cabecera).toBeHidden();
    return;
  }
  await expect(cabecera).toHaveCSS(
    "border-bottom",
    "2px solid rgb(22, 27, 34)",
  );
  await expect(cabecera).toHaveCSS("color", "rgb(22, 27, 34)");
  await expect(cabecera).toHaveCSS("font-weight", "600");
});

test("guardar una compra la deja en Guardadas, también al recargar", async ({
  page,
}) => {
  await abrir(page, "/oportunidades");
  const titulo = await titulos(page).first().innerText();
  await page
    .getByRole("button", { name: `Guardar: ${titulo}`, exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: `Guardada: ${titulo}`, exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByText("Guardada en la pestaña Guardados, solo en este navegador."),
  ).toHaveCount(1);
  await pestana(page, /^Guardados/).click();
  await expect(titulos(page)).toHaveText([titulo]);
  await abrir(page, "/oportunidades?vista=guardadas");
  await expect(titulos(page)).toHaveText([titulo]);
  await page.getByLabel("Buscar en guardados").fill("zzzz-sin-guardado");
  await expect(page.locator("ol.items > li").first()).toBeHidden();
  await expect(page.locator("ol.items > li").first()).toHaveCSS(
    "display",
    "none",
  );
  await expect(
    page.getByText("Sin coincidencias en esta página."),
  ).toBeVisible();
  await page.getByLabel("Buscar en guardados").fill("");
  await expect(titulos(page)).toHaveText([titulo]);
  await page.getByRole("button", { name: /^Guardada:/ }).click();
  await expect(page.getByText("Todavía no guardas concursos.")).toBeVisible();
});

test("al guardar la 101 dice cuál salió", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "radar:guardadas",
      JSON.stringify(Array.from({ length: 100 }, (_, i) => String(i + 1))),
    );
  });
  await abrir(page, "/oportunidades");
  // Como en navegadores anteriores: `.rg` atrapa lo que va fijo.
  await page.addStyleTag({ content: ".rg { contain: layout }" });
  const guardar = page.getByRole("button", { name: /^Guardar:/ });
  const avisos = page.getByText(/^Guardada\. Ya tenías 100/);
  await guardar.nth(2).click();
  await expect(avisos.getByRole("link", { name: "NOG 100" })).toHaveAttribute(
    "href",
    "/oportunidades/100",
  );
  // Otro, más arriba en la lista: queda solo su aviso.
  await guardar.first().click();
  await expect(avisos).toHaveCount(1);
  const enlace = avisos.getByRole("link", { name: "NOG 99" });
  await expect(enlace).toBeVisible();
  await expect(avisos).toBeInViewport({ ratio: 1 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  // A los 12 segundos sale, pero no con el foco en su enlace.
  await enlace.focus();
  await page.waitForTimeout(12_500);
  await expect(enlace).toBeFocused();
  await enlace.blur();
  await expect(avisos).toHaveCount(0);
});

test("si no se pudo quitar, lo dice 12 segundos desde el último intento", async ({
  page,
}) => {
  await abrir(page, "/oportunidades");
  await page
    .getByRole("button", { name: /^Guardar:/ })
    .first()
    .click();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("cuota", "QuotaExceededError");
    };
  });
  await page.clock.install();
  const quitar = page.getByRole("button", { name: /^Guardada:/ });
  const aviso = page.getByText(/^No se pudo quitar/);
  await quitar.click();
  await expect(aviso).toBeVisible();
  await page.clock.fastForward(11_000);
  await quitar.click();
  await page.clock.fastForward(11_000);
  await expect(aviso).toBeVisible();
  await page.clock.fastForward(2_000);
  await expect(aviso).toHaveCount(0);
  await expect(quitar).toHaveAttribute("aria-pressed", "true");
});

test("lo que quedó solo en memoria sigue aunque otra pestaña cambie la lista", async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    localStorage.setItem(
      "radar:guardadas",
      JSON.stringify(Array.from({ length: 98 }, (_, i) => String(i + 1))),
    );
  });
  const otra = await context.newPage();
  await abrir(page, "/oportunidades");
  await abrir(otra, "/oportunidades");
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("cuota", "QuotaExceededError");
    };
  });
  const cuenta = (n: number) =>
    expect(pestana(page, new RegExp(`Guardados\\s*${n}$`))).toBeVisible();
  const enMemoria = page.locator("li.it").first().getByRole("button");
  const enOtra = (fila: number) =>
    otra.locator("li.it").nth(fila).getByRole("button");
  await enMemoria.click();
  await cuenta(99);
  await enOtra(1).click();
  await cuenta(100);
  await enOtra(1).click();
  await cuenta(99);
  await expect(enMemoria).toHaveAttribute("aria-pressed", "true");
  // Con 100 escritas ya no cabe: nunca saca a una de esas.
  await enOtra(1).click();
  await enOtra(2).click();
  await expect(enMemoria).toHaveAttribute("aria-pressed", "false");
  await cuenta(100);
});

test("Orden marca el panel ocupado", async ({ page }) => {
  await abrir(page, "/oportunidades?q=mejoramiento");
  await page.route("**/oportunidades?**", async (ruta) => {
    await new Promise((listo) => setTimeout(listo, 800));
    await ruta.continue();
  });
  await page.getByRole("combobox", { name: "Orden" }).click();
  const cambio = page.getByRole("option", { name: "Más recientes" }).click();
  await expect(page.locator("#panel-compras")).toHaveAttribute(
    "aria-busy",
    "true",
  );
  await cambio;
  await expect(page).toHaveURL(/orden=recientes/);
});

test("la página sirve aunque falle el almacenamiento", async ({ page }) => {
  const errores: Error[] = [];
  page.on("pageerror", (error) => errores.push(error));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("bloqueado", "SecurityError");
      },
    });
  });
  await abrir(page, "/oportunidades");
  await page
    .getByRole("button", { name: /^Guardar:/ })
    .first()
    .click();
  await expect(pestana(page, /Guardados\s*1/)).toBeVisible();
  await expect(
    page.getByText(/^Guardada solo hasta que recargues/),
  ).toBeVisible();
  expect(await titulos(page).count()).toBeLessThanOrEqual(10);
  expect(errores).toEqual([]);
});

test("Más filtros mantiene su posición y no desborda", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "recorre los cinco anchos");
  for (const width of [320, 390, 768, 1000, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await abrir(page, "/oportunidades");
    await page.evaluate(() => document.fonts.ready);
    if (width < 960) await page.locator(".boton-filtros").click();
    const boton = page.locator(".mas summary");
    const antes = await boton.boundingBox();
    const ancho = () =>
      page.evaluate(() => document.documentElement.scrollWidth);
    expect(await ancho()).toBeLessThanOrEqual(width);
    await boton.click();
    const panel = page.locator(".bsq-mas");
    await expect(panel).toBeVisible();
    expect(await ancho()).toBeLessThanOrEqual(width);
    if (width >= 960) {
      expect((await boton.boundingBox())?.y).toBe(antes?.y);
      expect((await panel.boundingBox())?.width).toBe(
        (await page.locator("form.bsq").boundingBox())?.width,
      );
    }
  }
});

// El fixture real no tiene compras abiertas de «escritorios»: se busca un
// producto que sí está (2 abiertas de Guanagazapa, Escuintla).
test("buscar con teclado: producto, departamento y Buscar, con el formulario cargado", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "recorre los cinco anchos");
  for (const ancho of [320, 390, 768, 1000, 1440]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto("/oportunidades");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(ancho);
    const que = page.getByLabel("Producto, servicio o NOG");
    // Con loading.tsx el contenido llega en un div oculto y React lo mueve a
    // su lugar después de «load»: enfocarlo antes pierde el foco al moverlo.
    await expect(que).toBeVisible();
    await que.focus();
    await page.keyboard.type("mejoramiento");
    await page.keyboard.press("Tab");
    if (await page.locator(".boton-filtros").isVisible())
      await page.locator(".boton-filtros").click();
    const donde = page.getByLabel("Departamento");
    await donde.focus();
    await expect(donde).toBeFocused();
    await donde.click();
    await expect(page.getByRole("listbox")).toHaveAttribute(
      "aria-labelledby",
      "buscar-d-l",
    );
    await page.getByRole("option", { name: "Escuintla" }).click();
    await expect(page).toHaveURL(/departamento=Escuintla/);
    await page.getByRole("button", { name: "Buscar", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(
      /\/oportunidades\?q=mejoramiento&departamento=Escuintla/,
    );
    await expect(titulos(page)).toHaveCount(2);
    await expect(page.getByLabel("Producto, servicio o NOG")).toHaveValue(
      "mejoramiento",
    );
    await expect(page.getByLabel("Departamento")).toContainText("Escuintla");
    for (const campo of await page
      .locator(".bsq .in:visible, .bsq .btn:visible")
      .all()) {
      expect((await campo.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  }
});

for (const ruta of [
  "/oportunidades",
  BUSQUEDA,
  SIN_RESULTADOS,
  "/oportunidades?modalidad=cotizacion",
]) {
  test(`axe sin fallas: ${ruta}`, async ({ page }) => {
    await abrir(page, ruta);
    if (await page.locator(".boton-filtros").isVisible())
      await page.locator(".boton-filtros").click();
    // Incluye los filtros avanzados.
    await page.evaluate(() => {
      document.querySelectorAll("details").forEach((d) => {
        d.open = true;
      });
    });
    const { violations } = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      .analyze();
    expect(violations).toEqual([]);
  });
}

test("un título de 60 caracteres sin espacios no desborda a 360", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "mide a 360");
  await page.setViewportSize({ width: 360, height: 900 });
  await abrir(page, "/oportunidades");
  await titulos(page)
    .first()
    .evaluate((a) => {
      a.textContent = "A".repeat(60);
    });
  const { scroll, cliente } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(cliente);
});

test("buscar solo un número de NOG lleva a su detalle con 307", async ({
  page,
  request,
}) => {
  const respuesta = await request.get("/oportunidades?q=25454005", {
    maxRedirects: 0,
  });
  expect(respuesta.status()).toBe(307);
  expect(respuesta.headers()["location"]).toMatch(/\/oportunidades\/25454005$/);
  await page.goto("/oportunidades?q=25454005");
  await expect(page).toHaveURL(/\/oportunidades\/25454005$/);
});

test("«También» deja desmarcar los demás departamentos", async ({ page }) => {
  await abrir(
    page,
    "/oportunidades?q=mejoramiento&departamento=Guatemala&departamento=Sacatep%C3%A9quez",
  );
  const form = page.getByRole("search", { name: "Tu búsqueda" });
  if (await page.locator(".boton-filtros").isVisible())
    await page.locator(".boton-filtros").click();
  const otro = form.getByRole("checkbox", { name: "Sacatepéquez" });
  await expect(otro).toBeChecked();
  await otro.uncheck();
  await form.getByRole("button", { name: "Buscar" }).click();
  await expect(page).toHaveURL(
    /q=mejoramiento&departamento=Guatemala&excluir=&vista=todas$/,
  );
});

// v4.2: las 20 cotizaciones «S-0NN-2026 SUPERVISIÓN…» de la 13-2 del 16 nov.
test("«Ver los 20» abre los concursos casi iguales y vuelve a todos", async ({
  page,
}) => {
  await abrir(page, "/oportunidades");
  const fila = page.locator("li.grp");
  await expect(fila).toContainText("20 concursos casi iguales");
  await fila.getByRole("link", { name: "Ver los 20" }).click();
  await expect(page).toHaveURL(/[?&]grupo=\d+/);
  await expect(titulos(page)).toHaveCount(10);
  await page.getByRole("link", { name: "Siguiente →" }).click();
  await expect(titulos(page)).toHaveCount(10);
  await expect(page.locator("li.grp")).toHaveCount(0);
  for (const titulo of await titulos(page).allInnerTexts()) {
    expect(titulo).toMatch(/Supervisión de proyectos de obra civil$/iu);
  }
  await page.getByRole("link", { name: "Ver todos los concursos" }).click();
  await expect(page).not.toHaveURL(/grupo=/);
  await expect(page.locator("li.grp")).toHaveCount(1);
});

test("modalidad: se filtra con el teclado y no se pierde al buscar, ordenar ni volver", async ({
  page,
}) => {
  await abrir(page, "/oportunidades?q=mejoramiento");
  const filtro = page.getByRole("navigation", { name: "Modalidad" });
  await expect(filtro.locator("[aria-current]")).toHaveText(/Todas\s*\d+/);
  for (const boton of await filtro.getByRole("link").all()) {
    expect((await boton.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await filtro.getByRole("link", { name: "Todas" }).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const cotizacion = filtro.getByRole("link", { name: "Cotización" });
  await expect(cotizacion).toBeFocused();
  await expect(cotizacion).toHaveCSS("outline-width", "3px");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=mejoramiento&modalidad=cotizacion/);
  await expect(filtro.locator("[aria-current]")).toHaveText(/Cotización\s*\d+/);

  const primeros = page.locator(".etiquetas > span:first-child");
  expect(await primeros.count()).toBeGreaterThan(0);
  for (const texto of await primeros.allInnerTexts()) {
    expect(texto).toBe("Cotización");
  }
  // El número empieza con un espacio duro, para los lectores de pantalla.
  const n = (
    await pestana(page, /^Abiertos/)
      .locator(".n")
      .innerText()
  ).trim();
  await expect(page.locator(".cuenta")).toHaveText(
    new RegExp(`^${n} concursos? abiertos? de cotización con «mejoramiento»`),
  );

  await page.getByLabel("Producto, servicio o NOG").fill("supervision");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page).toHaveURL(/q=supervision.*modalidad=cotizacion/);
  await esperarHidratacion(page, "form.ord");
  await page.getByRole("combobox", { name: "Orden" }).click();
  await page.getByRole("option", { name: "Más recientes" }).click();
  await expect(page).toHaveURL(/modalidad=cotizacion.*orden=recientes/);
  await expect(
    page.getByRole("link", { name: "Crear alerta por correo" }),
  ).toHaveAttribute(
    "href",
    /^\/oportunidades\/alerta\?q=supervision&modalidad=cotizacion&desde=/,
  );

  await page.goto("/oportunidades?q=mejoramiento&modalidad=licitacion");
  await titulos(page).first().click();
  await page.getByRole("link", { name: "Volver a «mejoramiento»" }).click();
  await expect(page).toHaveURL(/q=mejoramiento&modalidad=licitacion/);
});

test("modalidad sin resultados: ofrece quitarla", async ({ page }) => {
  await abrir(page, "/oportunidades?q=mejoramiento&modalidad=subasta");
  // La subasta solo tiene botón si hay alguna o si es la que se está viendo.
  const filtro = page.getByRole("navigation", { name: "Modalidad" });
  await expect(filtro.locator("[aria-current]")).toHaveText(/Subasta\s*0/);
  await expect(filtro.getByRole("link", { name: "Todas" })).toBeVisible();
  await page
    .getByRole("link", { name: "Buscar en todas las modalidades" })
    .click();
  await expect(page).toHaveURL(/q=mejoramiento&vista=todas$/);
  await expect(titulos(page).first()).toBeVisible();
  await expect(filtro.getByRole("link", { name: "Subasta" })).toHaveCount(0);
});

// Como la búsqueda: es un enlace y el servidor manda la lista ya filtrada.
test("modalidad: el servidor filtra sin JavaScript", async ({ request }) => {
  const html = await (
    await request.get("/oportunidades?modalidad=licitacion")
  ).text();
  expect(html).toMatch(/\d+ concursos abiertos de licitación en todo el país/);
  expect(html).toContain('href="/oportunidades?modalidad=cotizacion&amp;vista');
});

for (const ruta of [
  "/",
  "/oportunidades?modalidad=compra-directa",
  SIN_RESULTADOS,
  "/oportunidades/alerta",
]) {
  test(`${ruta} no desborda a 320`, async ({ page }, info) => {
    test.skip(info.project.name !== "390", "mide a 320");
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(ruta);
    await expect(page.locator("h1")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const sobra = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(sobra).toBeLessThanOrEqual(0);
  });
}

test("un grupo inválido se explica en palabras", async ({ page }) => {
  const respuesta = await page.goto("/oportunidades?grupo=abc");
  expect(respuesta?.status()).toBe(200);
  // Sin el anunciador de rutas de Next, que también es role="alert".
  await expect(page.locator(".empty[role=alert]")).toContainText(
    "Revisa el grupo de compras casi iguales",
  );
});

async function consultar<T>(sql: string): Promise<T[]> {
  const client = crearCliente(urlBase());
  await client.connect();
  try {
    return (await client.query(sql)).rows as T[];
  } finally {
    await client.end();
  }
}

test.describe("«¿Te sirve?» en la bandeja de una alerta", () => {
  let ruta = "";

  test.beforeEach(async ({}, info) => {
    test.skip(info.project.name === "768", "a 390 y 1440");
    await consultar(
      "TRUNCATE alertas, alerta_destinatarios, alerta_respuestas, correo_registro CASCADE",
    );
    const [{ id }] = (await consultar<{ id: string }>(
      `INSERT INTO alertas (nombre, palabras, frecuencia, estado)
       VALUES ('mejoramiento', '{mejoramiento}', 'diaria', 'activa')
       RETURNING id`,
    )) as [{ id: string }];
    await consultar(
      `INSERT INTO alerta_destinatarios (alerta_id, email, estado)
       VALUES ('${id}', 'ana@example.com', 'confirmado')`,
    );
    ruta = `/oportunidades?alerta=${firmar(SECRETO, "ver", id, new Date(), 1)}&vista=todas`;
  });

  const fila = (page: Page) => page.locator("form.sirve").first();
  const boton = (f: Locator, nombre: "Sí" | "No") =>
    f.getByRole("button", { name: nombre, exact: true });
  const nogDe = (f: Locator) => f.locator('input[name="nog"]').inputValue();
  /** Las llamadas a la acción: POST con la cabecera Next-Action. */
  const accion = (page: Page, manejar: Parameters<Page["route"]>[1]) =>
    page.route(
      (url) => url.pathname === "/oportunidades",
      async (r, pedido) =>
        pedido.method() === "POST" && pedido.headers()["next-action"]
          ? manejar(r, pedido)
          : r.continue(),
    );
  const capturar = (page: Page, estado: string) =>
    fila(page)
      .locator("xpath=ancestor::li[1]")
      .screenshot({
        path: `e2e/resultados/capturas/sirve-${estado}-${test.info().project.name}.png`,
        style: "nextjs-portal { display: none }",
      });

  async function abrirAlerta(page: Page) {
    await page.goto(ruta);
    await esperarHidratacion(page, "form.sirve");
  }

  test("presiona al instante, confirma, cambia y queda al recargar", async ({
    page,
  }) => {
    await abrirAlerta(page);
    const f = fila(page);
    const nog = await nogDe(f);
    await expect(f).toContainText(
      "Nos ayuda a mejorar tus avisos. No oculta ninguna compra.",
    );
    await expect(boton(f, "Sí")).toHaveAttribute("aria-pressed", "false");
    await capturar(page, "sin-responder");

    // Hover y presionado se distinguen.
    await boton(f, "No").hover();
    const estilo = (b: Locator) =>
      b.evaluate((el) => {
        const c = getComputedStyle(el);
        return `${c.backgroundColor} ${c.borderColor}`;
      });
    const hover = await estilo(boton(f, "No"));

    let soltar = () => {};
    const retenida = new Promise<void>((r) => (soltar = r));
    await accion(page, async (r) => {
      await Promise.race([retenida, new Promise((t) => setTimeout(t, 2000))]);
      await r.continue();
    });
    await boton(f, "Sí").click();
    await expect(boton(f, "Sí")).toHaveAttribute("aria-pressed", "true", {
      timeout: 1000,
    });
    await expect(f).toHaveAttribute("aria-busy", "true");
    await page.mouse.move(0, 0);
    expect(await estilo(boton(f, "Sí"))).not.toBe(hover);
    soltar();
    const vivo = f.locator('[aria-live="polite"]');
    await expect(vivo).toHaveText("Gracias, anotado.");
    await expect(f).not.toHaveAttribute("aria-busy", "true");
    await capturar(page, "presionado");
    const caja = await boton(f, "Sí").boundingBox();
    expect(caja!.height).toBeGreaterThanOrEqual(44);

    await boton(f, "No").click();
    await expect(vivo).toHaveText("Cambiado a: no te sirve.");
    await expect(boton(f, "No")).toHaveAttribute("aria-pressed", "true");
    await expect(boton(f, "Sí")).toHaveAttribute("aria-pressed", "false");
    expect(
      await consultar(
        `SELECT respuesta FROM alerta_respuestas WHERE nog = ${nog}`,
      ),
    ).toEqual([{ respuesta: "no" }]);

    await page.reload();
    await expect(boton(fila(page), "No")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  test("si la acción falla, vuelve a como estaba y lo dice", async ({
    page,
  }) => {
    await abrirAlerta(page);
    const f = fila(page);
    await accion(page, (r) => r.fulfill({ status: 500, body: "fallo" }));
    await boton(f, "Sí").click();
    // Con red, un error del servidor no habla de la conexión.
    await expect(f.getByRole("alert")).toHaveText(
      "No pudimos guardar. Inténtalo en un momento.",
    );
    await expect(f.getByRole("alert")).toHaveCSS(
      "border-left",
      "3px solid rgb(22, 27, 34)",
    );
    await expect(boton(f, "Sí")).toHaveAttribute("aria-pressed", "false");
    await capturar(page, "error");
    expect(await consultar("SELECT 1 FROM alerta_respuestas")).toHaveLength(0);
  });

  test("si la acción no responde, a los 15 s lo dice", async ({ page }) => {
    await abrirAlerta(page);
    const f = fila(page);
    // Nunca responde: la fila no se puede quedar ocupada sin decir nada.
    await accion(page, () => new Promise<void>(() => {}));
    await boton(f, "Sí").click();
    await expect(f).toHaveAttribute("aria-busy", "true");
    await expect(f.getByRole("alert")).toHaveText(
      "Radar está tardando en responder. Recarga la página para ver si se guardó.",
      { timeout: 20_000 },
    );
  });

  test("tras un despliegue, pide recargar", async ({ page }) => {
    await abrirAlerta(page);
    const f = fila(page);
    // Lo que responde Next cuando la acción ya no existe en el servidor.
    await accion(page, (r) =>
      r.fulfill({
        status: 404,
        headers: { "x-nextjs-action-not-found": "1" },
        body: "",
      }),
    );
    await boton(f, "Sí").click();
    await expect(f.getByRole("alert")).toHaveText(
      "Radar se actualizó. Recarga la página e inténtalo de nuevo.",
    );
    await expect(boton(f, "Sí")).toHaveAttribute("aria-pressed", "false");
  });

  test("«Gracias, anotado.» no se queda al cambiar de pestaña", async ({
    page,
  }) => {
    await abrirAlerta(page);
    await boton(fila(page), "Sí").click();
    await expect(page.getByText("Gracias, anotado.")).toBeVisible();
    await pestana(page, /^Nuevos/).click();
    await expect(pestana(page, /^Nuevos/)).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByText("Gracias, anotado.")).toHaveCount(0);
    await pestana(page, /^Abiertos/).click();
    await expect(pestana(page, /^Abiertos/)).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByText("Gracias, anotado.")).toHaveCount(0);
    // La respuesta sí sigue guardada.
    await expect(boton(fila(page), "Sí")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("al cambiar de pestaña dice cuántos hay con sus palabras", async ({
    page,
  }) => {
    await page.addInitScript(oirAvisos);
    await abrirAlerta(page);
    const dichos = [
      "3 concursos nuevos con «mejoramiento» en todo el país.",
      "5 concursos abiertos con «mejoramiento» en todo el país.",
    ];
    await pestana(page, /^Nuevos/).press("Enter");
    await expect.poll(() => oido(page)).toEqual(dichos.slice(0, 1));
    await pestana(page, /^Abiertos/).press("Enter");
    await expect.poll(() => oido(page)).toEqual(dichos);
  });

  test("sin conexión, la página no se cae", async ({ page, context }) => {
    await abrirAlerta(page);
    const f = fila(page);
    await context.setOffline(true);
    await boton(f, "Sí").click();
    await expect(f.getByRole("alert")).toHaveText(
      "No pudimos conectar. Revisa tu conexión e inténtalo de nuevo.",
    );
    await expect(boton(f, "Sí")).toHaveAttribute("aria-pressed", "false");
    await expect(page).toHaveURL(/\/oportunidades\?alerta=/);
    await expect(page.getByText("Radar tardó en responder")).toHaveCount(0);
    await context.setOffline(false);
  });

  test.describe("sin JS", () => {
    test.use({ javaScriptEnabled: false });

    // Sin JS la bandeja pide JavaScript (loading.tsx), pero el HTML trae el
    // formulario: su POST tiene que guardar y volver a la bandeja.
    test("guarda y vuelve a la bandeja con Sí presionado", async ({ page }) => {
      await page.goto(ruta);
      const nog = await nogDe(fila(page));
      const [respuesta] = await Promise.all([
        page.waitForResponse((r) => r.request().method() === "POST"),
        fila(page).evaluate((f: HTMLFormElement) =>
          f.requestSubmit(f.querySelector<HTMLButtonElement>('[value="si"]')),
        ),
      ]);
      expect(respuesta.status()).toBe(200);
      await page.waitForLoadState();
      await expect(page).toHaveURL(/\/oportunidades\?alerta=/);
      await expect(page.locator("noscript h1")).toHaveText(
        "Concursos abiertos",
      );
      const suya = page.locator("form.sirve", {
        has: page.locator(`input[value="${nog}"]`),
      });
      // Oculto (lo muestra React): por CSS, no por rol.
      await expect(suya.locator('button[value="si"]')).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(
        await consultar(
          `SELECT respuesta FROM alerta_respuestas WHERE nog = ${nog}`,
        ),
      ).toEqual([{ respuesta: "si" }]);
    });
  });
});

test("con la navegación lenta, «Ver los N» y «Ver todos los concursos» atenúan la lista", async ({
  page,
}) => {
  await abrir(page, "/oportunidades");
  // Las navegaciones del cliente piden el RSC con la cabecera `rsc`.
  await page.route("**/oportunidades?*", async (r, pedido) => {
    if (pedido.headers()["rsc"]) {
      await new Promise((t) => setTimeout(t, 1500));
    }
    await r.continue();
  });
  const panel = page.locator("#panel-compras");
  await page.getByRole("link", { name: "Ver los 20" }).click();
  await expect(panel).toHaveAttribute("aria-busy", "true");
  await expect(page).toHaveURL(/[?&]grupo=\d+/);
  await expect(panel).not.toHaveAttribute("aria-busy", "true");
  await page.getByRole("link", { name: "Ver todos los concursos" }).click();
  await expect(panel).toHaveAttribute("aria-busy", "true");
  await expect(page).not.toHaveURL(/grupo=/);
  await expect(panel).not.toHaveAttribute("aria-busy", "true");
});

test("«Departamento» salta por letra: «es» y Enter deja Escuintla", async ({
  page,
}) => {
  await page.goto("/oportunidades");
  await esperarHidratacion(page, "#buscar-d");
  if (await page.locator(".boton-filtros").isVisible())
    await page.locator(".boton-filtros").click();
  const donde = page.getByLabel("Departamento");
  await expect(donde).toBeVisible();
  await donde.focus();
  // Las letras se juntan si van a menos de 500 ms: con la máquina cargada la
  // «s» llega tarde y hay que volver a teclear.
  await expect(async () => {
    await page.keyboard.type("es");
    await expect(page.getByRole("option", { name: "Escuintla" })).toHaveClass(
      /activa/,
      { timeout: 700 },
    );
  }).toPass();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(donde).toContainText("Escuintla");
});

test("«Departamento» se aplica al elegir, con progreso, y Atrás lo deshace", async ({
  page,
}) => {
  await page.goto("/oportunidades");
  await esperarHidratacion(page, "#buscar-d");
  if (await page.locator(".boton-filtros").isVisible())
    await page.locator(".boton-filtros").click();
  const donde = page.getByLabel("Departamento");
  await expect(donde).toBeVisible();
  const que = page.getByLabel("Producto, servicio o NOG");
  await que.fill("mejoramiento");
  await page.route("**/oportunidades?**", async (ruta) => {
    await new Promise((listo) => setTimeout(listo, 800));
    await ruta.continue();
  });
  await donde.click();
  await page.getByRole("option", { name: "Escuintla" }).click();
  const panel = page.locator("#panel-compras");
  await expect(panel).toHaveAttribute("aria-busy", "true");
  await expect(donde).toContainText("Escuintla");
  await expect(page).toHaveURL(
    /\/oportunidades\?q=mejoramiento&departamento=Escuintla&vista=todas$/,
  );
  await expect(panel).not.toHaveAttribute("aria-busy", "true");
  await expect(titulos(page)).toHaveCount(2);
  await expect(donde).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/\/oportunidades$/);
  await expect(donde).toContainText("Todo el país");
  await expect(que).toHaveValue("");
});

test("sin resultados sigue ofreciendo recibirlos por correo", async ({
  page,
}) => {
  await page.goto("/oportunidades?q=zzzxq");
  await expect(page.getByText("Crear alerta por correo")).toBeVisible();
});

test("al cambiar el orden, el grupo sigue solo si los filtros no cambiaron", async ({
  page,
}) => {
  const abrirGrupo = async () => {
    await abrir(page, "/oportunidades");
    await page
      .locator("li.grp")
      .getByRole("link", { name: "Ver los 20" })
      .click();
    await expect(page).toHaveURL(/[?&]grupo=\d+/);
  };
  const recientes = async () => {
    await page.locator("#orden").click();
    await page.getByRole("option", { name: "Más recientes" }).click();
    await expect(page).toHaveURL(/[?&]orden=recientes/);
  };
  await abrirGrupo();
  await recientes();
  await expect(page).toHaveURL(/[?&]grupo=\d+/);

  await abrirGrupo();
  await page.locator("#buscar-q").fill("mejoramiento");
  await recientes();
  await expect(page).toHaveURL(/[?&]q=mejoramiento/);
  await expect(page).not.toHaveURL(/grupo=/);
  await expect(titulos(page)).not.toHaveCount(0);
});

/**
 * Apunta lo que diría un lector de pantalla desde que la página empieza a
 * cargar: lo que entra en una región viva y lo que dice el anunciador de Next.
 * Lo que se quita no se anuncia, y dentro de aria-busy puede perderse.
 */
function oirAvisos() {
  const VIVA = "[role=status], [role=alert], [aria-live]";
  const todo = { childList: true, characterData: true, subtree: true };
  window.dichos = [];
  new MutationObserver((cambios) => {
    for (const { type, target, addedNodes } of cambios) {
      const nuevos = Array.from(addedNodes).filter((n) => n instanceof Element);
      const next = nuevos.find((n) => n.matches("next-route-announcer"));
      if (next) {
        const raiz = next.shadowRoot!;
        new MutationObserver(() => {
          window.dichos.push({ de: "Next", texto: raiz.textContent });
        }).observe(raiz, todo);
      }
      const region = (
        target instanceof Element ? target : target.parentElement
      )?.closest(VIVA);
      const hablan = !region
        ? nuevos
            .flatMap((n) => [n, ...Array.from(n.querySelectorAll(VIVA))])
            .filter((n) => n.matches(VIVA))
        : type === "characterData" || addedNodes.length > 0
          ? [region]
          : [];
      for (const r of hablan) {
        if (r.textContent && !r.closest("[aria-busy=true]")) {
          window.dichos.push({
            de: r.matches(".list > *") ? "lista" : "otra",
            texto: r.textContent,
          });
        }
      }
    }
  }).observe(document, todo);
}

/** Todo lo dicho hasta ahora, en orden: un aviso doble o de más también sale. */
const oido = (page: Page, de?: "lista") =>
  page.evaluate(
    (de) => window.dichos.filter((d) => !de || d.de === de).map((d) => d.texto),
    de,
  );

test.describe("al cambiar lo que se ve, dice una vez qué se muestra y cuántos hay", () => {
  const ABIERTOS = "31 concursos abiertos en todo el país.";
  const GUARDADA = "Guardada en la pestaña Guardados, solo en este navegador.";

  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== "1440", "no depende del ancho");
    await page.addInitScript(oirAvisos);
  });

  /** Abre la página y marca la región: tiene que ser siempre el mismo nodo. */
  async function abrirYMarcar(page: Page, ruta = "/oportunidades") {
    await abrir(page, ruta);
    const region = page.locator(".list > [role=status]");
    await expect(region).toHaveCount(1);
    await expect(region).toBeEmpty();
    await region.evaluate((nodo) => nodo.setAttribute("data-marca", "1"));
  }

  /** Un aviso doble llegaría después: espera y vuelve a mirar. */
  async function soloDijo(page: Page, dichos: string[]) {
    await page.waitForTimeout(500);
    expect(await oido(page)).toEqual(dichos);
    await expect(page.locator(".list > [role=status]")).toHaveCount(1);
    await expect(page.locator(".list > [data-marca]")).toHaveCount(1);
  }

  const modalidad = (page: Page, nombre: string) =>
    page
      .getByRole("navigation", { name: "Modalidad" })
      .getByRole("link", { name: nombre });

  test("pestaña, modalidad y departamento: la frase de la pantalla, y el foco no se mueve", async ({
    page,
  }) => {
    await abrirYMarcar(page);
    // Con el servidor lento tampoco se cambia la región por la del esqueleto.
    await page.route("**/oportunidades?*", async (ruta) => {
      await new Promise((listo) => setTimeout(listo, 300));
      await ruta.continue();
    });
    const departamento = page.getByLabel("Departamento");
    const NADA = "No hay concursos abiertos con esta búsqueda.";
    const dichos: string[] = [];
    for (const [control, opcion, frase] of [
      [pestana(page, /^Nuevos/), "", "4 concursos nuevos en todo el país."],
      [pestana(page, /^Abiertos/), "", ABIERTOS],
      [
        modalidad(page, "Cotización"),
        "",
        "25 concursos abiertos de cotización en todo el país.",
      ],
      [modalidad(page, "Todas"), "", ABIERTOS],
      [departamento, "Guatemala", "24 concursos abiertos en Guatemala."],
      [departamento, "Petén", NADA],
      // La misma frase otra vez: también se anuncia.
      [modalidad(page, "Licitación"), "", NADA],
      [
        pestana(page, /^Nuevos/),
        "",
        "No hubo concursos nuevos en licitación desde ayer a las 7:00\u00a0a.\u00a0m. El día anterior tampoco llegaron.",
      ],
    ] as const) {
      if (opcion === "") {
        await control.press("Enter");
      } else {
        await control.click();
        await page.getByRole("option", { name: opcion, exact: true }).click();
      }
      dichos.push(frase);
      await expect.poll(() => oido(page)).toEqual(dichos);
      await expect(page.locator("#panel-compras")).toContainText(frase);
      await expect(control).toBeFocused();
    }
    await page.goBack();
    await soloDijo(page, [...dichos, NADA]);
  });

  test("al ordenar o pasar de página calla; al filtrar desde la página 2 dice el conteo", async ({
    page,
  }) => {
    await abrirYMarcar(page);
    // Solo la de la lista: las páginas pueden tener su propio aviso (#126).
    const lista = () => oido(page, "lista");
    await page.getByRole("combobox", { name: "Orden" }).click();
    await page.getByRole("option", { name: "Más recientes" }).click();
    await expect(page).toHaveURL(/orden=recientes/);
    await page.getByRole("link", { name: "Siguiente →" }).press("Enter");
    await expect(page.locator(".pag-n")).toHaveText(/^Página 2 de/);
    await modalidad(page, "Cotización").press("Enter");
    const dichos = ["25 concursos abiertos de cotización en todo el país."];
    await expect.poll(lista).toEqual(dichos);
    await modalidad(page, "Todas").press("Enter");
    dichos.push(ABIERTOS);
    await expect.poll(lista).toEqual(dichos);
    await page.getByRole("combobox", { name: "Por página" }).click();
    await page.getByRole("option", { name: "20", exact: true }).click();
    await expect(page.locator(".pag-n")).toHaveText("Página 1 de 1");
    await page.waitForTimeout(500);
    expect(await lista()).toEqual(dichos);
  });

  test("un grupo de casi iguales: qué se muestra al abrirlo y al cerrarlo", async ({
    page,
  }) => {
    await abrirYMarcar(page);
    const grupo =
      "20 compras casi iguales: misma unidad, mismo día y mismo título salvo el número.";
    await page.getByRole("link", { name: "Ver los 20" }).press("Enter");
    await expect.poll(() => oido(page)).toEqual([grupo]);
    await expect(page.locator("#panel-compras")).toContainText(grupo);
    await page
      .getByRole("link", { name: "Ver todos los concursos" })
      .press("Enter");
    await expect.poll(() => oido(page)).toEqual([grupo, ABIERTOS]);
    await soloDijo(page, [grupo, ABIERTOS]);
  });

  test("Guardados: el número final, sin repetir lo que dice Guardar", async ({
    page,
  }) => {
    await abrirYMarcar(page);
    const guardados = pestana(page, /^Guardados/);
    const guardar = page.getByRole("button", { name: /^Guardar:/ });
    await guardados.press("Enter");
    const dichos = ["Todavía no guardas concursos."];
    await expect.poll(() => oido(page)).toEqual(dichos);
    await pestana(page, /^Abiertos/).press("Enter");
    dichos.push(ABIERTOS);
    await expect.poll(() => oido(page)).toEqual(dichos);
    await guardar.first().press("Enter");
    dichos.push(GUARDADA);
    await expect.poll(() => oido(page)).toEqual(dichos);
    // Atrás trae la lista de antes, vacía: espera a la de ahora.
    await page.goBack();
    dichos.push("1 concurso guardado abierto.");
    await expect.poll(() => oido(page)).toEqual(dichos);
    await expect(guardados).toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: /^Guardada:/ }).press("Enter");
    await expect(page.getByText("Todavía no guardas concursos.")).toBeVisible();
    dichos.push("No quedan concursos guardados.");
    await expect.poll(() => oido(page)).toEqual(dichos);
    await soloDijo(page, dichos);
  });

  test("salir de Guardados antes de que llegue su lista también dice qué se muestra", async ({
    page,
  }) => {
    await abrirYMarcar(page);
    await pestana(page, /^Guardados/).press("Enter");
    const dichos = ["Todavía no guardas concursos."];
    await expect.poll(() => oido(page)).toEqual(dichos);
    await pestana(page, /^Abiertos/).press("Enter");
    dichos.push(ABIERTOS);
    await expect.poll(() => oido(page)).toEqual(dichos);
    await page
      .getByRole("button", { name: /^Guardar:/ })
      .first()
      .press("Enter");
    dichos.push(GUARDADA);
    await expect.poll(() => oido(page)).toEqual(dichos);
    let soltar = () => {};
    const retenida = new Promise<void>((listo) => (soltar = listo));
    await page.route(/vista=guardadas&nog=/, async (ruta) => {
      await retenida;
      await ruta.continue();
    });
    const pedida = page.waitForRequest(/vista=guardadas&nog=/);
    await page.goBack();
    await pedida;
    await expect(pestana(page, /^Guardados/)).toHaveAttribute(
      "aria-current",
      "page",
    );
    await pestana(page, /^Abiertos/).press("Enter");
    dichos.push(ABIERTOS);
    await expect.poll(() => oido(page)).toEqual(dichos);
    soltar();
    await soloDijo(page, dichos);
  });

  test("Guardados al cargar calla; al volver cuenta también los que cerraron", async ({
    page,
  }) => {
    // El 1 no existe: para la bandeja ya no está abierto.
    await page.addInitScript(() => {
      localStorage.setItem("radar:guardadas", '["25454005","32146396","1"]');
    });
    await abrirYMarcar(page, "/oportunidades?vista=guardadas");
    await expect(titulos(page)).toHaveCount(2);
    await soloDijo(page, []);
    await pestana(page, /^Abiertos/).press("Enter");
    await expect.poll(() => oido(page)).toEqual([ABIERTOS]);
    await pestana(page, /^Guardados/).press("Enter");
    const dichos = [
      ABIERTOS,
      "2 concursos guardados abiertos. 1 concurso guardado ya no está abierto.",
    ];
    await expect.poll(() => oido(page)).toEqual(dichos);
    await soloDijo(page, dichos);
  });
});
