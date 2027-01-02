import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { esperarHidratacion } from "./hidratacion";

/** Vigente y abierta, con 2 parecidas (ver sembrar.ts). */
const ABIERTA = "25454005";
/** En Evaluación, con 6 parecidas: no es oportunidad. */
const EVALUACION = "31947042";
const BUSQUEDA = "/oportunidades?q=mejoramiento%2C+vitamina%2C+supervision";

for (const [nombre, nog] of [
  ["abierta", ABIERTA],
  ["evaluacion", EVALUACION],
] as const) {
  test(`detalle ${nombre}: sin desplazamiento horizontal`, async ({
    page,
  }, info) => {
    await page.goto(`/oportunidades/${nog}`);
    await expect(page.locator("h1")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const { scroll, cliente } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      cliente: document.documentElement.clientWidth,
    }));
    expect(scroll).toBeLessThanOrEqual(cliente);
    await expect(page.locator("#tab-compras")).toBeVisible();
    if (nog === EVALUACION)
      await expect(page.locator("#monto svg")).toBeVisible();
    await page.screenshot({
      path: `e2e/resultados/capturas/detalle-${nombre}-${info.project.name}.png`,
      fullPage: true,
      style: "nextjs-portal { display: none }",
    });
  });
}

test("pocas compras: aviso como línea de texto, cifras y tabla", async ({
  page,
}) => {
  await page.goto(`/oportunidades/${ABIERTA}`);
  const esp = page.locator("section.esp");
  await expect(esp.locator("#h-esp")).toHaveText(
    "Qué se adjudicó en compras parecidas",
  );
  await expect(esp.locator(".base")).toContainText(
    "Según 2 compras de esta unidad y del mismo rubro",
  );
  await expect(esp.locator("p.aviso")).toContainText(
    "Describen lo que pasó, no califican a nadie.",
  );
  await expect(esp.locator("p.aviso svg")).toHaveCount(0);
  await expect(esp.locator(".cifra")).toHaveCount(2);
  await expect(esp.locator("#monto .falta").first()).toContainText(
    "2 compras con el dato: Q80,700 y Q84,000.",
  );
  await expect(page.locator("table.rec6")).toBeVisible();
  await expect(page.locator("table.rec6 tbody tr")).toHaveCount(2);
});

test("«Ver en Guatecompras» abre la ficha del NOG", async ({
  page,
  context,
}) => {
  await context.route("https://www.guatecompras.gt/**", (ruta) =>
    ruta.fulfill({ body: "Guatecompras" }),
  );
  await page.goto(`/oportunidades/${ABIERTA}`);
  await expect(page.getByText("Abierto, recibe ofertas")).toBeVisible();
  const movil = page.viewportSize()!.width < 720;
  const ofertar = page.locator(movil ? ".bar .btn-pri" : ".hd .btn-pri");
  await expect(ofertar).toBeVisible();
  // Al cargar las fuentes el título se vuelve a medir y mueve el botón: un clic
  // a media mudanza cae fuera.
  await esperarHidratacion(page, "h1.ttl");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  const [ventana] = await Promise.all([
    page.waitForEvent("popup"),
    ofertar.click(),
  ]);
  expect(ventana.url()).toBe(
    `https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=${ABIERTA}`,
  );
});

test("el cierre completo queda sobre la barra sin bajar a 320, 360 y 390", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "barra móvil");
  for (const nog of ["28873629", ABIERTA]) {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto(`/oportunidades/${nog}`);
    await esperarHidratacion(page, "h1.ttl");
    await page.evaluate(() => document.fonts.ready);
    const cierre = page.locator(".linea > p.strong").first();
    await expect(cierre).toHaveText(/^(Cierra el|Fecha de cierre)/);
    await expect(page.locator(".hd-acts")).toBeHidden();
    for (const width of [360, 320, 390]) {
      await page.setViewportSize({ width, height: 760 });
      await expect(cierre).toBeInViewport({ ratio: 1 });
      const caja = (await cierre.boundingBox())!;
      const barra = (await page.locator(".bar").boundingBox())!;
      expect(caja.y + caja.height, `NOG ${nog} a ${width}`).toBeLessThanOrEqual(
        barra.y,
      );
    }
  }
});

test("WhatsApp lleva el NOG y la URL de la página", async ({ page }) => {
  await page.goto(`/oportunidades/${ABIERTA}`);
  const enlace = page.locator(".hd a[href^='https://wa.me']");
  await expect(enlace).toHaveCount(1);
  const href = (await enlace.getAttribute("href")) ?? "";
  expect(href.startsWith("https://wa.me/?text=")).toBe(true);
  const mensaje = new URL(href).searchParams.get("text") ?? "";
  expect(mensaje).toContain(`NOG ${ABIERTA}`);
  expect(mensaje).toContain(
    `${new URL(page.url()).origin}/oportunidades/${ABIERTA}`,
  );
});

test("una compra que no es oportunidad: su estado, sin ofertar", async ({
  page,
}) => {
  await page.goto(`/oportunidades/${EVALUACION}`);
  await expect(page.locator(".hd .st")).toHaveText(
    "En evaluación · ya no recibe ofertas",
  );
  await expect(
    page.locator(".hd").getByText("recibe ofertas", { exact: false }),
  ).toHaveCount(1);
  await expect(page.getByRole("link", { name: /^Ofertar/ })).toHaveCount(0);
  // v6.2: la tabla muestra las 5 más recientes y enlaza a Análisis.
  await expect(page.locator("table.rec6 tbody tr")).toHaveCount(5);
});

test("/oportunidades/abc: 404 de v4", async ({ page }) => {
  const respuesta = await page.goto("/oportunidades/abc");
  expect(respuesta?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "No encontramos esta página" }),
  ).toBeVisible();
  await expect(page.locator(".rg .top")).toHaveCount(1);
});

test("volver regresa a la misma búsqueda desde las tres pestañas", async ({
  page,
}) => {
  const volver = page.locator("a.back");
  for (const vista of ["nuevas", "todas"]) {
    const desde = `${BUSQUEDA}&vista=${vista}`;
    await page.goto(desde);
    await page.locator(".it-t a").first().click();
    await expect(page).toHaveURL(/\/oportunidades\/\d+\?/);
    await expect(volver).toHaveText(
      "Volver a «mejoramiento, vitamina, supervision»",
    );
    await volver.click();
    await expect(page).toHaveURL(desde);
  }
  // Guardadas: se guarda una y se abre desde esa pestaña.
  await page.goto(`${BUSQUEDA}&vista=todas`);
  await page
    .getByRole("button", { name: /^Guardar:/ })
    .first()
    .click();
  await page
    .getByRole("navigation", { name: "Qué concursos ver" })
    .getByRole("link", { name: /^Guardados/ })
    .click();
  await expect(page.locator(".it-t a")).toHaveCount(1);
  await page.locator(".it-t a").first().click();
  await expect(volver).toHaveText("Volver a Guardados");
  await volver.click();
  await expect(page).toHaveURL(/vista=guardadas/);
  await expect(page.locator(".it-t a")).toHaveCount(1);
});

test("sin búsqueda, volver lleva a la bandeja", async ({ page }) => {
  await page.goto(`/oportunidades/${ABIERTA}`);
  await expect(page.locator(".migas a").last()).toHaveText("Oportunidades");
  await expect(page.locator(".migas a").last()).toHaveAttribute(
    "href",
    "/oportunidades",
  );
});

test("al final del scroll, la barra fija no tapa el último contenido", async ({
  page,
}) => {
  await page.goto(`/oportunidades/${ABIERTA}`);
  const barra = page.locator(".bar");
  const ancho = page.viewportSize()?.width ?? 0;
  // v6.2: desde 720 las acciones van en el encabezado y no hay barra.
  if (ancho >= 720) {
    await expect(barra).toBeHidden();
    return;
  }
  await expect(barra).toBeVisible();
  // La barra deja de flotar al terminar el contenido, justo antes del pie.
  await page
    .locator("footer.pie")
    .evaluate((pie) =>
      window.scrollBy(0, pie.getBoundingClientRect().top - window.innerHeight),
    );
  const ultimo = page.locator(".side > :last-child").last();
  await expect(ultimo).toBeInViewport({ ratio: 1 });
  const [caja, tapa] = await Promise.all([
    ultimo.boundingBox(),
    barra.boundingBox(),
  ]);
  expect(caja!.y + caja!.height).toBeLessThanOrEqual(tapa!.y);
  // Y nada queda debajo de la barra salvo el pie.
  const debajo = await page.evaluate(() => {
    const barra = document.querySelector(".bar")!.getBoundingClientRect();
    const x = barra.left + 4;
    return Array.from(document.querySelectorAll("main .sec, main dl")).some(
      (el) => {
        const r = el.getBoundingClientRect();
        return r.bottom > barra.top + 1 && r.top < barra.bottom && r.right > x;
      },
    );
  });
  expect(debajo).toBe(false);
});

test("barra fija: ningún texto cortado a 320, 360 y 390", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "recorre 320, 360 y 390");
  for (const ancho of [320, 360, 390]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    await page.goto(`/oportunidades/${ABIERTA}`);
    await page.evaluate(() => document.fonts.ready);
    // Guardar y WhatsApp (íconos) y Ofertar.
    const botones = page.locator(".bar .btn");
    await expect(botones).toHaveCount(3);
    for (const boton of await botones.all()) {
      const { scroll, cliente } = await boton.evaluate((el) => ({
        scroll: el.scrollWidth,
        cliente: el.clientWidth,
      }));
      expect(scroll, `${ancho} px`).toBeLessThanOrEqual(cliente);
    }
    await expect(page.locator(".bar .btn-pri")).toHaveAccessibleName(
      /^Ofertar en Guatecompras/,
    );
    for (const boton of await botones.all()) {
      const caja = await boton.boundingBox();
      expect(caja!.width).toBeGreaterThanOrEqual(44);
      expect(caja!.x + caja!.width).toBeLessThanOrEqual(ancho);
    }
    const wa = page
      .locator(".bar")
      .getByRole("link", { name: "Compartir por WhatsApp" });
    const caja = await wa.filter({ visible: true }).boundingBox();
    expect(caja?.width).toBeGreaterThanOrEqual(44);
    expect(caja?.height).toBeGreaterThanOrEqual(44);
  }
});

test("«Consúltalo en Guatecompras» y los enlaces en línea miden 44 px", async ({
  page,
}) => {
  await page.goto(`/oportunidades/${ABIERTA}`);
  await expect(page.getByRole("tab").first()).toBeVisible();
  for (const enlace of await page.locator("main a.hit").all()) {
    if (await enlace.isVisible()) {
      expect((await enlace.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  }
});

for (const nog of [ABIERTA, EVALUACION]) {
  test(`axe sin fallas: detalle ${nog}`, async ({ page }) => {
    await page.goto(`/oportunidades/${nog}`);
    await expect(page.locator("h1")).toBeVisible();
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
  await page.goto(`/oportunidades/${ABIERTA}`);
  // Medir con las fuentes finales: con las de respaldo el ancho cambia y la
  // prueba fallaba 3 de cada 10 veces.
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.locator("h1").evaluate((h) => {
    h.textContent = "A".repeat(60);
  });
  const { scroll, cliente } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(cliente);
});

// 344 y 359 quedan justo por debajo del corte de la marca (v4.css, 359 px).
for (const [ancho, fuentes] of [
  [320, "finales"],
  [320, "de respaldo"],
  [344, "finales"],
  [359, "finales"],
  [360, "finales"],
  [360, "de respaldo"],
] as const) {
  test(`encabezado sin desborde a ${ancho} con fuentes ${fuentes}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "390", "mide por debajo de 390");
    if (fuentes === "de respaldo") {
      // Red lenta: la página se ve con la fuente de respaldo un rato.
      await page.route(/\.woff2$/, (ruta) => ruta.abort());
    }
    await page.setViewportSize({ width: ancho, height: 900 });
    for (const ruta of [
      `/oportunidades/${ABIERTA}`,
      "/analisis",
      "/analisis/proceso/29921414",
      "/analisis?pestana=cercanas",
      "/oportunidades",
      "/",
    ]) {
      await page.goto(ruta);
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      const { scroll, cliente } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        cliente: document.documentElement.clientWidth,
      }));
      expect(scroll, ruta).toBeLessThanOrEqual(cliente);
    }
    // La etiqueta «Adjudicada, Q…» queda dentro de su franja con cualquier
    // fuente: un margen de px de la página no basta como prueba.
    await page.goto("/analisis/proceso/29921414");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    const franja = await page.locator(".puntos").boundingBox();
    const etiqueta = await page.locator(".puntos .lbl").boundingBox();
    expect(etiqueta!.x).toBeGreaterThanOrEqual(franja!.x - 0.5);
    expect(etiqueta!.x + etiqueta!.width).toBeLessThanOrEqual(
      franja!.x + franja!.width + 0.5,
    );
  });
}

// En una columna (por debajo de 620) la etiqueta se acomoda a la franja; desde
// 620 va centrada en el punto, con el tope de 16 a 84 %.
for (const ancho of [380, 420, 460, 600, 620, 640, 768]) {
  test(`etiqueta «Adjudicada» dentro de su franja a ${ancho}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "390", "mide entre 380 y 768");
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto("/analisis/proceso/29921414");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    const franja = await page.locator(".puntos").boundingBox();
    const etiqueta = await page.locator(".puntos .lbl").boundingBox();
    expect(etiqueta!.x).toBeGreaterThanOrEqual(franja!.x - 0.5);
    expect(etiqueta!.x + etiqueta!.width).toBeLessThanOrEqual(
      franja!.x + franja!.width + 0.5,
    );
  });
}

// Título real de 5 líneas a 390: se corta en 3 y el botón lo abre.
test("el título completo conserva el punto final", async ({ page }) => {
  await page.goto(`/oportunidades/${ABIERTA}`);
  await esperarHidratacion(page, "h1.ttl");
  const boton = page.getByRole("button", { name: "Ver título completo" });
  // El título se vuelve a medir cuando cargan las fuentes: el botón puede
  // aparecer después de la primera mirada.
  await expect(async () => {
    if ((await boton.count()) > 0) {
      await boton.click({ timeout: 1_000 });
    }
    await expect(page.locator("h1.ttl")).toHaveText(/\.$/, { timeout: 500 });
  }).toPass();
});

test("«Ver título completo» abre y cierra un título largo", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "el título se corta a 390");
  await page.goto("/oportunidades/30640318");
  await esperarHidratacion(page, "h1.ttl");
  const h1 = page.locator("h1.ttl");
  const boton = page.getByRole("button", { name: "Ver título completo" });
  await expect(boton).toHaveAttribute("aria-expanded", "false");
  await expect(boton).toHaveAttribute(
    "aria-controls",
    (await h1.getAttribute("id"))!,
  );
  const cerrado = (await h1.boundingBox())!.height;
  await boton.click();
  const menos = page.getByRole("button", { name: "Ver menos" });
  await expect(menos).toHaveAttribute("aria-expanded", "true");
  expect((await h1.boundingBox())!.height).toBeGreaterThan(cerrado);
  expect(
    await h1.evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
  ).toBe(true);
  await menos.click();
  await expect(boton).toBeVisible();
  expect((await h1.boundingBox())!.height).toBe(cerrado);
});

// Con la fuente de respaldo el título cabe en 3 líneas; con la final ocupa 4 y
// la caja sigue igual (#146).
for (const [caso, ruta, ancho, desde] of [
  ["concurso", "/oportunidades/32366973", 567, null],
  ["ficha de Análisis", "/analisis/proceso/32366973", 567, null],
  [
    "concurso, desde la bandeja",
    "/oportunidades/32366973",
    567,
    "/oportunidades?q=mejoramiento&vista=todas",
  ],
] as const) {
  test(`«Ver título completo» aparece si la fuente llega tarde: ${caso}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "390", "fija su propio ancho");
    await page.setViewportSize({ width: ancho, height: 900 });
    let soltar = () => {};
    const detenidas = new Promise<void>((listo) => (soltar = listo));
    await page.route(/\.woff2/, async (r) => {
      await detenidas;
      await r.continue();
    });
    await page.goto(desde ?? ruta, { waitUntil: "commit" });
    if (desde) {
      await esperarHidratacion(page);
      await page.locator(`a[href^="${ruta}"]`).first().click();
    }
    await esperarHidratacion(page, "h1.ttl");
    const h1 = page.locator("h1.ttl");
    const seCorta = () =>
      h1.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
    const boton = page.getByRole("button", { name: "Ver título completo" });
    await expect(boton).toHaveCount(0);
    expect(await seCorta()).toBe(false);
    soltar();
    await expect.poll(seCorta).toBe(true);
    await expect(boton).toBeVisible();
    await boton.click();
    expect(await seCorta()).toBe(false);
  });
}

test("«Antes de ofertar»: no tapa el cierre ni queda bajo la barra", async ({
  page,
}, info) => {
  await page.goto(`/oportunidades/${ABIERTA}`);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".linea .strong").first()).toBeInViewport({
    ratio: 1,
  });
  const bloque = page.getByRole("region", { name: "Antes de ofertar" });
  await expect(bloque.getByRole("listitem")).toHaveCount(3);
  await expect(bloque).toContainText(
    "Confirma la fecha y la hora de cierre, y el lugar de entrega.",
  );
  await expect(bloque.getByRole("link")).toHaveAttribute(
    "href",
    `https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=${ABIERTA}`,
  );
  // Con el bloque a la vista, su enlace queda libre de la barra fija.
  await bloque.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await bloque.getByRole("link").click({ trial: true });
  await page.screenshot({
    path: `e2e/resultados/capturas/antes-de-ofertar-${info.project.name}.png`,
    style: "nextjs-portal { display: none }",
  });

  await page.goto(`/oportunidades/${EVALUACION}`);
  await expect(page.locator("h1")).toBeVisible();
  await expect(bloque).toHaveCount(0);
  await expect(page.getByText("RGAE")).toHaveCount(0);
});

test("el foco de teclado queda libre de la barra móvil", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "barra móvil");
  await page.goto(`/oportunidades/${ABIERTA}`);
  await expect(page.locator("#tab-compras")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.locator(".migas a").last().focus();
  for (let paso = 0; paso < 35; paso++) {
    await page.keyboard.press("Tab");
    const foco = page.locator(":focus");
    if (await foco.evaluate((el) => !!el.closest(".bar"))) return;
    const caja = await foco.boundingBox();
    const barra = await page.locator(".bar").boundingBox();
    expect(
      caja!.y + Math.min(caja!.height, 44),
      await foco.innerText(),
    ).toBeLessThanOrEqual(barra!.y);
  }
  throw new Error("El foco no llegó a la barra de acciones");
});

for (const nog of [ABIERTA, EVALUACION]) {
  test(`montos de la tabla sin cortes en el concurso ${nog}`, async ({
    page,
  }, info) => {
    await page.goto(`/oportunidades/${nog}`);
    await expect(page.locator("#tab-compras")).toBeVisible();
    if (nog === EVALUACION)
      await expect(page.locator("#monto svg")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const montos = page.locator(".rec6 td.fig");
    await expect(montos.first()).toBeVisible();
    for (const monto of await montos.all()) {
      const lineas = await monto.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length;
      });
      expect(lineas).toBe(1);
    }
    // En una captura de página completa la barra debe quedar en su
    // posición final, sin cubrir filas a mitad de la imagen.
    await page.screenshot({
      path: `e2e/resultados/capturas/concurso-${nog}-${info.project.name}.png`,
      fullPage: true,
      style: "nextjs-portal {display:none} .concurso .bar {position:static}",
    });
  });
}

for (const id of ["compras", "ofertas", "datos"]) {
  test(`el enlace directo a #${id} deja las pestañas debajo del encabezado`, async ({
    page,
  }) => {
    await page.goto(`/oportunidades/${EVALUACION}#${id}`);
    const fila = page.getByRole("tablist", { name: "Detalle del concurso" });
    const panel = page.locator("#" + id);
    await expect(panel).toHaveAttribute("role", "tabpanel");
    await expect(panel).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(fila).toBeInViewport({ ratio: 1 });
    const cabecera = (await page.locator(".top").boundingBox())!;
    const tabs = (await fila.boundingBox())!;
    const inicio = (await panel.boundingBox())!.y;
    expect(tabs.y).toBeGreaterThanOrEqual(cabecera.y + cabecera.height);
    expect(inicio).toBeGreaterThanOrEqual(tabs.y + tabs.height - 1);
    expect(inicio).toBeLessThan(page.viewportSize()!.height);
    const y = await page.evaluate(() => scrollY);
    await fila
      .getByRole("tab", {
        name: id === "compras" ? "Ofertas y plazos" : "Compras parecidas",
      })
      .click();
    await expect(panel).toBeHidden();
    expect(await page.evaluate(() => scrollY)).toBe(y);
  });
}

for (const [caso, ruta] of [
  ["título largo", "32366973"],
  ["título corto", "32445172"],
  ["compras parecidas", "32146396"],
  ["ancla a otra pestaña", "32146396#datos"],
]) {
  test(`el enlace de avisos no se mueve al hidratar: ${caso}`, async ({
    page,
  }) => {
    const errores: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") errores.push(m.text());
    });
    // Con los JS detenidos se ve lo primero que pinta el navegador.
    let soltar = () => {};
    const detenidos = new Promise<void>((listo) => (soltar = listo));
    await page.route(/\/_next\/.*\.js/, async (r) => {
      await detenidos;
      await r.continue();
    });
    await page.goto(`/oportunidades/${ruta}`, { waitUntil: "commit" });
    const enlace = page.getByRole("link", {
      name: "Recibir concursos como este por correo",
    });
    await expect(enlace).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    if (!ruta!.includes("#")) await enlace.scrollIntoViewIfNeeded();
    const pestanas = page.getByRole("tablist", {
      name: "Detalle del concurso",
    });
    await expect(pestanas).toHaveCount(0);
    const lugar = () =>
      enlace.evaluate((a) => {
        const { y } = a.getBoundingClientRect();
        return { pantalla: Math.round(y), pagina: Math.round(y + scrollY) };
      });
    const antes = await lugar();
    soltar();
    await expect(pestanas).toBeVisible();
    await esperarHidratacion(page, "h1.ttl");
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 100))),
    );
    expect(await lugar()).toEqual(antes);
    expect(errores.filter((e) => /hydrat|script tag/i.test(e))).toEqual([]);
  });
}

test("regresar a la dirección sin ancla abre la primera pestaña", async ({
  page,
}) => {
  await page.goto(`/oportunidades/${ABIERTA}`);
  const pestanas = page.getByRole("tablist", { name: "Detalle del concurso" });
  await expect(
    pestanas.getByRole("tab", { name: "Compras parecidas" }),
  ).toHaveAttribute("aria-selected", "true");
  await pestanas.getByRole("tab", { name: "Ofertas y plazos" }).click();
  await expect(page).toHaveURL(/#ofertas$/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/oportunidades/${ABIERTA}$`));
  await expect(
    pestanas.getByRole("tab", { name: "Compras parecidas" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#compras")).toBeVisible();
});
