import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { firmar } from "../packages/core/src/tokens";
import { crearCliente } from "../packages/etl/src/postgres";
import { SECRETO, urlBase } from "./entorno";
import { esperarHidratacion } from "./hidratacion";

const BUSQUEDA = "/oportunidades?q=mejoramiento+vitamina+supervision";

const titulos = (page: Page) => page.locator(".it-t a");
/** Las pestañas son enlaces de navegación (aria-current), no role="tab". */
const pestana = (page: Page, nombre: RegExp) =>
  page
    .getByRole("navigation", { name: "Qué compras ver" })
    .getByRole("link", { name: nombre });

/** Las cuentas de «Guardadas» salen al hidratar: ya se puede interactuar. */
async function abrir(page: Page, ruta: string): Promise<void> {
  await page.goto(ruta);
  await expect(pestana(page, /Guardadas\s*\d+/)).toBeVisible();
}

for (const [nombre, ruta] of [
  ["inicio", "/oportunidades"],
  ["busqueda", BUSQUEDA],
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
  await expect(titulos(page)).toHaveCount(12);
  await expect(page.locator("li.grp")).toHaveCount(1);
  for (const objetivo of await page
    .locator(".it-t a, .tab, .it .btn, .grp .btn, .more .lnk")
    .all()) {
    const caja = await objetivo.boundingBox();
    expect(caja?.height).toBeGreaterThanOrEqual(44);
  }
});

test("con búsqueda: nuevas, qué se busca y coincidencias", async ({ page }) => {
  await abrir(page, BUSQUEDA);
  await expect(
    page.getByRole("complementary", { name: "Tu búsqueda" }),
  ).toContainText("Todo el país");
  await expect(titulos(page)).toHaveCount(4);
  await expect(page.locator(".new")).toHaveCount(4);
  await expect(page.locator(".it-match")).toHaveCount(4);
  await expect(page.getByText("coincide por significado")).toHaveCount(0);
  await expect(
    page.getByText(/Actualizado hoy, 24 de noviembre/),
  ).toBeVisible();
  await expect(page.locator(".strip")).toHaveCount(0);
});

test("las pestañas son navegación: Tab las recorre y Enter navega", async ({
  page,
}) => {
  await abrir(page, BUSQUEDA);
  const tira = page.getByRole("navigation", { name: "Qué compras ver" });
  const nuevas = pestana(page, /^Nuevas/);
  const todas = pestana(page, /^Todas/);
  const guardadas = pestana(page, /^Guardadas/);
  // Sin el patrón de pestañas de ARIA.
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByRole("tablist")).toHaveCount(0);
  await expect(page.getByRole("tabpanel")).toHaveCount(0);
  await expect(tira.getByRole("link")).toHaveCount(3);
  await expect(nuevas).toHaveAttribute("aria-current", "page");
  await expect(tira.locator("[aria-current]")).toHaveCount(1);
  for (let i = 0; i < 12; i += 1) {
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
  await page.keyboard.press("Tab");
  await expect(todas).toBeFocused();
  for (const [propiedad, valor] of [
    ["outline-style", "solid"],
    ["outline-width", "3px"],
    ["outline-color", "rgb(29, 95, 214)"],
  ] as const) {
    await expect(todas).toHaveCSS(propiedad, valor);
  }
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=mejoramiento.*vista=todas/);
  await expect(todas).toHaveAttribute("aria-current", "page");
  await expect(nuevas).not.toHaveAttribute("aria-current", /.*/);
  await page.keyboard.press("Shift+Tab");
  await expect(nuevas).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(guardadas).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(guardadas).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Todavía no guardas compras.")).toBeVisible();
  // La activa conserva su estilo (mismo que en tokens.css).
  await expect(guardadas).toHaveCSS("font-weight", "600");
  await expect(nuevas).toHaveCSS("font-weight", "500");
  await page.keyboard.press("Tab");
  // El foco también se ve fuera de las pestañas.
  const siguiente = page.locator(":focus");
  await expect(siguiente).toHaveCSS("outline-width", "3px");
});

test("plazo y parecidas: cada uno en su línea y con su etiqueta", async ({
  page,
}) => {
  await abrir(page, BUSQUEDA);
  const datos = page.locator(".it-facts").first();
  const [plazo, parecidas] = await Promise.all([
    datos.locator("dt").nth(0).boundingBox(),
    datos.locator("dt").nth(1).boundingBox(),
  ]);
  const ancho = page.viewportSize()?.width ?? 0;
  if (ancho === 768) {
    // Dos columnas, como en la captura del diseño.
    expect(parecidas?.y).toBe(plazo?.y);
  } else {
    expect(parecidas?.y).toBeGreaterThan(plazo?.y ?? Infinity);
    expect(Math.round(parecidas?.x ?? 0)).toBe(Math.round(plazo?.x ?? -1));
  }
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
    page.getByText("Guardada en la pestaña Guardadas, solo en este navegador."),
  ).toHaveCount(1);
  await pestana(page, /^Guardadas/).click();
  await expect(titulos(page)).toHaveText([titulo]);
  await abrir(page, "/oportunidades?vista=guardadas");
  await expect(titulos(page)).toHaveText([titulo]);
  await page.getByRole("button", { name: /^Guardada:/ }).click();
  await expect(page.getByText("Todavía no guardas compras.")).toBeVisible();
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
  await expect(pestana(page, /Guardadas\s*1/)).toBeVisible();
  await expect(titulos(page)).toHaveCount(12);
  expect(errores).toEqual([]);
});

// El fixture real no tiene compras abiertas de «escritorios»: se busca un
// producto que sí está (2 abiertas de Guanagazapa, Escuintla).
test("buscar con teclado: producto y departamento, y «Cambiar» precargado", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "recorre 360, 390 y 1440");
  for (const ancho of [360, 390, 1440]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto("/oportunidades");
    const que = page.getByLabel("¿Qué vendes?");
    // Con loading.tsx el contenido llega en un div oculto y React lo mueve a
    // su lugar después de «load»: enfocarlo antes pierde el foco al moverlo.
    await expect(que).toBeVisible();
    await que.focus();
    await page.keyboard.type("mejoramiento");
    await page.keyboard.press("Tab");
    const donde = page.getByLabel("¿Dónde entregas?");
    await expect(donde).toBeFocused();
    await donde.selectOption("Escuintla");
    await page.keyboard.press("Tab");
    await expect(page.getByText("Rubro y unidad compradora")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Buscar" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(
      /\/oportunidades\?q=mejoramiento&departamento=Escuintla/,
    );
    await expect(titulos(page)).toHaveCount(2);
    const cambiar = page.locator(".cambiar > summary");
    await expect(cambiar).toBeVisible();
    expect((await cambiar.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await cambiar.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.locator(".cambiar").getByLabel("¿Qué vendes?"),
    ).toHaveValue("mejoramiento");
    await expect(
      page.locator(".cambiar").getByLabel("¿Dónde entregas?"),
    ).toHaveValue("Escuintla");
    for (const campo of await page
      .locator(".cambiar .in:visible, .cambiar .btn:visible")
      .all()) {
      expect((await campo.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  }
});

for (const ruta of ["/oportunidades", BUSQUEDA]) {
  test(`axe sin fallas: ${ruta}`, async ({ page }) => {
    await abrir(page, ruta);
    // Con búsqueda, el formulario de «Cambiar» abierto también se revisa.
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

test("«Cambiar» deja desmarcar los demás departamentos", async ({ page }) => {
  await abrir(
    page,
    "/oportunidades?q=mejoramiento&departamento=Guatemala&departamento=Sacatep%C3%A9quez",
  );
  const cambiar = page.locator(".cambiar");
  await cambiar.locator("> summary").click();
  const otro = cambiar.getByRole("checkbox", { name: "Sacatepéquez" });
  await expect(otro).toBeChecked();
  await otro.uncheck();
  await cambiar.getByRole("button", { name: "Buscar" }).click();
  await expect(page).toHaveURL(/departamento=Guatemala&vista=nuevas$/);
});

// v4.2: las 20 cotizaciones «S-0NN-2026 SUPERVISIÓN…» de la 13-2 del 16 nov.
test("«Ver las 20» abre las compras casi iguales y vuelve a todas", async ({
  page,
}) => {
  await abrir(page, "/oportunidades");
  const fila = page.locator("li.grp");
  await expect(fila).toContainText("20 compras casi iguales");
  await fila.getByRole("link", { name: "Ver las 20" }).click();
  await expect(page).toHaveURL(/[?&]grupo=\d+/);
  await expect(titulos(page)).toHaveCount(20);
  await expect(page.locator("li.grp")).toHaveCount(0);
  for (const titulo of await titulos(page).allInnerTexts()) {
    expect(titulo).toMatch(/Supervisión de proyectos de obra civil$/iu);
  }
  await page.getByRole("link", { name: "Ver todas las compras" }).click();
  await expect(page).not.toHaveURL(/grupo=/);
  await expect(page.locator("li.grp")).toHaveCount(1);
});

test("un grupo inválido se explica en palabras", async ({ page }) => {
  const respuesta = await page.goto("/oportunidades?grupo=abc");
  expect(respuesta?.status()).toBe(200);
  await expect(page.getByRole("alert")).toContainText(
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
    await pestana(page, /^Nuevas/).click();
    await expect(pestana(page, /^Nuevas/)).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByText("Gracias, anotado.")).toHaveCount(0);
    await pestana(page, /^Todas/).click();
    await expect(pestana(page, /^Todas/)).toHaveAttribute(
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
        "Compras abiertas para tu negocio",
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

test("con la navegación lenta, «Ver las N» y «Ver todas las compras» atenúan la lista", async ({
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
  await page.getByRole("link", { name: "Ver las 20" }).click();
  await expect(panel).toHaveAttribute("aria-busy", "true");
  await expect(page).toHaveURL(/[?&]grupo=\d+/);
  await expect(panel).not.toHaveAttribute("aria-busy", "true");
  await page.getByRole("link", { name: "Ver todas las compras" }).click();
  await expect(panel).toHaveAttribute("aria-busy", "true");
  await expect(page).not.toHaveURL(/grupo=/);
  await expect(panel).not.toHaveAttribute("aria-busy", "true");
});
