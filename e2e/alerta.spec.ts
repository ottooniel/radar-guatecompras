import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { crearCliente } from "../packages/etl/src/postgres";
import { firmar } from "../packages/core/src/tokens";
import { SECRETO, urlBase } from "./entorno";
import { esperarHidratacion } from "./hidratacion";

const CORREOS = join(process.cwd(), "apps/web/.correos");

async function consultar<T>(sql: string): Promise<T[]> {
  const client = crearCliente(urlBase());
  await client.connect();
  try {
    return (await client.query(sql)).rows as T[];
  } finally {
    await client.end();
  }
}

// Cada ancho empieza sin alertas: los límites por correo se cuentan en la base.
test.beforeEach(async () => {
  await consultar(
    "TRUNCATE alertas, alerta_destinatarios, alerta_respuestas, correo_registro CASCADE",
  );
  await rm(CORREOS, { recursive: true, force: true });
});

const sinDesborde = async (page: Page) => {
  const { scroll, cliente } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(cliente);
};

/** Pone el foco con Tab: falla si no se llega con el teclado. */
async function tabHasta(page: Page, nombre: string | RegExp, rol: Rol) {
  const destino = page.getByRole(rol, { name: nombre, exact: true }).first();
  await expect(destino).toBeVisible();
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press("Tab");
    if (await destino.evaluate((el) => el === document.activeElement)) {
      return;
    }
  }
  throw new Error(`No se llega con Tab a ${String(nombre)}`);
}
type Rol = Parameters<Page["getByRole"]>[0];

/**
 * Abre el formulario y dice si va por pasos: se mira lo que se ve (el diseño
 * cambia en 900 px de contenedor, no en un ancho de ventana).
 */
async function abrirFormulario(
  page: Page,
  ruta = "/oportunidades/alerta",
): Promise<boolean> {
  await page.goto(ruta);
  await esperarHidratacion(page, "form");
  return page.getByRole("button", { name: /^Siguiente/ }).isVisible();
}

test("errores: marcan el campo o el grupo y llevan el foco", async ({
  page,
}) => {
  const porPasos = await abrirFormulario(page);
  const boton = page.getByRole("button", {
    name: porPasos ? /^Siguiente/ : "Guardar alerta",
  });
  await boton.click();
  const texto = page.getByLabel("Descríbelo en tus palabras");
  await expect(texto).toHaveAttribute("aria-invalid", "true");
  await expect(texto).toBeFocused();
  await expect(texto).toHaveAccessibleDescription(/Agrega al menos una/);

  await texto.fill("escritorios");
  await boton.click();
  if (porPasos) {
    await page.getByRole("button", { name: /^Siguiente/ }).click();
  }
  const deps = page.getByRole("group", { name: "O elige departamentos" });
  await expect(deps).toHaveAttribute("aria-invalid", "true");
  await expect(deps).toBeFocused();
  await sinDesborde(page);

  await page.getByRole("checkbox", { name: "Todo el país" }).check();
  await boton.click();
  if (porPasos) {
    await page.getByRole("button", { name: "Guardar alerta" }).click();
  }
  const correo = page.getByLabel("Tu correo");
  await expect(correo).toHaveAttribute("aria-invalid", "true");
  await expect(correo).toBeFocused();
  expect(await consultar("SELECT 1 FROM alertas")).toHaveLength(0);
});

test("por pasos, el foco va al título del paso nuevo", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await abrirFormulario(page)).toBe(true);
  const titulo = (nombre: RegExp) =>
    page.getByRole("heading", { name: nombre });
  await page.getByLabel("Descríbelo en tus palabras").fill("escritorios");
  await page.getByRole("button", { name: /^Siguiente/ }).click();
  await expect(titulo(/Dónde puedes entregar/)).toBeFocused();
  await page.getByRole("checkbox", { name: "Todo el país" }).check();
  await page.getByRole("button", { name: /^Siguiente/ }).click();
  await expect(titulo(/A quién le avisamos/)).toBeFocused();
  await page.getByRole("button", { name: "Atrás" }).click();
  await expect(titulo(/Dónde puedes entregar/)).toBeFocused();
  await page.getByRole("button", { name: "Atrás" }).click();
  await expect(titulo(/Qué vendes/)).toBeFocused();
});

test("crear con el teclado, confirmar y responder", async ({ page }, info) => {
  const porPasos = await abrirFormulario(page);

  await tabHasta(page, "Descríbelo en tus palabras", "textbox");
  await page.keyboard.type("mantenimiento, escritorios");
  const resumen = page.locator("summary", { hasText: "Rubros:" });
  await resumen.focus();
  await page.keyboard.press("Enter");
  await tabHasta(page, "Otros tipos de bienes o servicios", "checkbox");
  await page.keyboard.press("Space");

  if (porPasos) {
    await tabHasta(page, "Siguiente: dónde entregas", "button");
    await page.keyboard.press("Enter");
  }
  await tabHasta(page, "Guatemala", "checkbox");
  await page.keyboard.press("Space");
  await tabHasta(
    page,
    "Solo de estas unidades compradoras (opcional)",
    "searchbox",
  );
  // La unidad 13-2 trae las compras de mantenimiento del fixture.
  await page.keyboard.type("13-2");
  const sugerencia = page.locator(".sug button").first();
  await expect(sugerencia).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(sugerencia).toBeFocused();
  await page.keyboard.press("Enter");

  if (porPasos) {
    await tabHasta(page, "Siguiente: a quién avisamos", "button");
    await page.keyboard.press("Enter");
  }
  await tabHasta(page, "Tu correo", "textbox");
  await page.keyboard.type("Uno@example.com");
  await tabHasta(page, "Agregar otro correo", "button");
  await page.keyboard.press("Enter");
  await tabHasta(page, "Correo 2", "textbox");
  await page.keyboard.type("dos@example.com");

  if (porPasos) {
    await page.getByRole("button", { name: "Ver ejemplos" }).click();
  }
  // Por pasos, la cifra va en la línea corta; en escritorio, en el título.
  await expect(
    page
      .locator(porPasos ? ".pv-s" : ".pv-n")
      .getByText(/\d+/)
      .first(),
  ).toBeVisible();
  await sinDesborde(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: info.outputPath("alerta.png"),
    fullPage: true,
  });

  await tabHasta(page, "Guardar alerta", "button");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeVisible();
  await expect(page.getByText("u•••@example.com")).toBeVisible();
  await sinDesborde(page);

  const archivos = await readdir(CORREOS);
  expect(archivos).toHaveLength(2);
  const [primero] = await consultar<{ id: string }>(
    "SELECT id FROM alerta_destinatarios WHERE email = 'uno@example.com'",
  );
  const html = await readFile(
    join(
      CORREOS,
      archivos.find((a) => a.includes(primero!.id))!,
    ),
    "utf8",
  );
  const enlace = /href="([^"]+\/alertas\/confirmar\?t=[^"]+)"/.exec(html)![1]!;

  // Abrir el enlace no confirma.
  await page.goto(enlace.replace(/^https?:\/\/[^/]+/, ""));
  await esperarHidratacion(page, "form");
  await sinDesborde(page);
  const estados = () =>
    consultar<{ estado: string; prueba: number | null }>(
      `SELECT d.estado, (a.prueba_hasta::date - d.confirmado_en::date) AS prueba
       FROM alerta_destinatarios d JOIN alertas a ON a.id = d.alerta_id
       ORDER BY d.email DESC`,
    );
  expect((await estados()).map((e) => e.estado)).toEqual([
    "pendiente",
    "pendiente",
  ]);

  await page.getByRole("button", { name: "Confirmar mi correo" }).click();
  await expect(page).toHaveURL(/\/oportunidades\?alerta=/);
  expect(await estados()).toEqual([
    { estado: "confirmado", prueba: null },
    { estado: "pendiente", prueba: null },
  ]);

  await expect(page.getByText(/^Te avisamos por correo/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Editar esta alerta" }),
  ).toBeVisible();
  await page.getByRole("link", { name: /^Abiertos/ }).click();
  // Son casi iguales y salen juntas: se abren para responder una.
  await page.getByRole("link", { name: /^Ver los \d+$/ }).click();
  const si = page.getByRole("button", { name: "Sí" }).first();
  await si.click();
  await expect(si).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Gracias, anotado.")).toBeVisible();
  expect(await consultar("SELECT respuesta FROM alerta_respuestas")).toEqual([
    { respuesta: "si" },
  ]);
  await sinDesborde(page);
  await page.screenshot({
    path: info.outputPath("bandeja-alerta.png"),
    fullPage: true,
  });

  await page.getByRole("link", { name: "Editar esta alerta" }).click();
  await esperarHidratacion(page, "form");
  await expect(
    page.getByRole("heading", { name: "Edita tu alerta" }),
  ).toBeVisible();
  await sinDesborde(page);
  const bandeja = page.getByRole("link", {
    name: "Ver la bandeja de esta alerta",
  });
  expect((await bandeja.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await bandeja.click();
  await expect(page).toHaveURL(/\/oportunidades\?alerta=/);
  await expect(page.getByText(/^Te avisamos por correo/)).toBeVisible();
});

const casilla = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Modalidades incluidas" })
    .getByRole("checkbox", { name });
const DIARIO =
  "Las compras directas suelen cerrar en 2 o 3 días. Por eso este aviso es diario.";

test("una alerta nueva trae compra directa y cotización, a la vista, y es diaria", async ({
  page,
}, info) => {
  const porPasos = await abrirFormulario(page);
  const seguir = async () => {
    if (porPasos) {
      await page.getByRole("button", { name: /^Siguiente/ }).click();
    }
  };
  await page.getByLabel("Descríbelo en tus palabras").fill("escritorios");
  await seguir();
  await page.getByRole("checkbox", { name: "Todo el país" }).check();
  await expect(
    casilla(page, "Compra directa con oferta electrónica"),
  ).toBeChecked();
  await expect(casilla(page, "Cotización")).toBeChecked();
  await expect(casilla(page, "Licitación pública")).not.toBeChecked();
  await expect(casilla(page, "Subasta electrónica inversa")).not.toBeChecked();
  await sinDesborde(page);
  await page.screenshot({
    path: `e2e/resultados/capturas/alerta-modalidades-${info.project.name}.png`,
    fullPage: true,
    style: "nextjs-portal { display: none }",
  });
  await seguir();
  const semanal = page.getByRole("radio", { name: /semanal/ });
  await expect(page.getByText(DIARIO)).toBeVisible();
  await expect(semanal).toHaveCount(0);
  await sinDesborde(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // Sin compra directa se puede semanal; al volver a marcarla, es diaria.
  const directa = casilla(page, "Compra directa con oferta electrónica");
  const alLugar = async (accion: () => Promise<void>) => {
    if (porPasos) {
      await page.getByRole("button", { name: "Atrás" }).click();
    }
    await accion();
    await seguir();
  };
  await alLugar(() => directa.uncheck());
  await expect(page.getByText(DIARIO)).toHaveCount(0);
  await semanal.check();
  await alLugar(() => directa.check());
  await expect(page.getByText(DIARIO)).toBeVisible();
  await expect(page.getByRole("radio", { name: /cada mañana/ })).toBeChecked();

  await page.getByLabel("Tu correo").fill("uno@example.com");
  await page.getByRole("button", { name: "Guardar alerta" }).click();
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeVisible();
  expect(
    await consultar(
      "SELECT cardinality(modalidades) AS n, frecuencia FROM alertas",
    ),
  ).toEqual([{ n: 2, frecuencia: "diaria" }]);
});

test("una guardada como «todas» se abre con las cuatro y se guarda igual", async ({
  page,
}) => {
  await llenarAlerta(page);
  await page.getByRole("button", { name: "Guardar alerta" }).click();
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeVisible();
  // Como las que se crearon antes del filtro.
  const [alerta] = await consultar<{ id: string; version: number }>(
    "UPDATE alertas SET modalidades = '{}' RETURNING id, enlaces_version AS version",
  );
  const token = firmar(
    SECRETO,
    "editar",
    alerta!.id,
    new Date(),
    alerta!.version,
  );
  const porPasos = await abrirFormulario(
    page,
    `/oportunidades/alerta/editar?t=${token}`,
  );
  const siguiente = page.getByRole("button", { name: /^Siguiente/ });
  if (porPasos) {
    await siguiente.click();
  }
  const casillas = page
    .getByRole("group", { name: "Modalidades incluidas" })
    .getByRole("checkbox");
  await expect(casillas).toHaveCount(4);
  for (const una of await casillas.all()) {
    await expect(una).toBeChecked();
  }
  if (porPasos) {
    await siguiente.click();
  }
  await page.getByRole("button", { name: "Guardar alerta" }).click();
  await expect(
    page.getByRole("heading", { name: "Alerta guardada" }),
  ).toBeVisible();
  expect(
    await consultar("SELECT modalidades, frecuencia FROM alertas"),
  ).toEqual([{ modalidades: [], frecuencia: "diaria" }]);
});

test("desde la bandeja filtrada, la alerta trae la palabra y solo esa modalidad", async ({
  page,
}) => {
  await page.goto("/oportunidades?modalidad=compra-directa&q=medicamentos");
  await page
    .getByRole("link", { name: "Recibir estos concursos por correo" })
    .click();
  await esperarHidratacion(page, "form.frm");
  await expect(
    page.getByRole("button", { name: "Quitar medicamentos" }),
  ).toBeVisible();
  const siguiente = page.getByRole("button", { name: /^Siguiente/ });
  if (await siguiente.isVisible()) {
    await siguiente.click();
  }
  await expect(
    casilla(page, "Compra directa con oferta electrónica"),
  ).toBeChecked();
  await expect(casilla(page, "Cotización")).not.toBeChecked();
});

test("sin conexión, «Guardar alerta» avisa y no borra lo escrito", async ({
  page,
  context,
}) => {
  const porPasos = await abrirFormulario(page);
  const texto = page.getByLabel("Descríbelo en tus palabras");
  await texto.fill("escritorios");
  if (porPasos) {
    await page.getByRole("button", { name: /^Siguiente/ }).click();
  }
  await page.getByRole("checkbox", { name: "Todo el país" }).check();
  if (porPasos) {
    await page.getByRole("button", { name: /^Siguiente/ }).click();
  }
  const correo = page.getByLabel("Tu correo");
  await correo.fill("uno@example.com");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Guardar alerta" }).click();
  await expect(page.locator("p.err[role=alert]")).toHaveText(
    "No pudimos conectar. Revisa tu conexión e inténtalo de nuevo.",
  );
  await expect(page.getByText("Radar tardó en responder")).toHaveCount(0);
  await expect(correo).toHaveValue("uno@example.com");
  await expect(texto).toHaveValue("escritorios");
  await context.setOffline(false);
  expect(await consultar("SELECT 1 FROM alertas")).toHaveLength(0);
});

const AVISO_TARDANZA =
  "Radar está tardando en responder. Recarga la página para ver si se hizo.";
const AVISO_TARDANZA_FORMULARIO =
  "Radar está tardando en responder. Espera un poco más: si recargas la página, se pierde lo que escribiste.";

/** Cuelga la server action: el aviso de 15 s tiene que salir igual. */
async function colgarAccion(page: Page, ruta: string) {
  await page.route(
    (url) => url.pathname === ruta,
    async (r, pedido) => {
      if (pedido.method() === "POST" && pedido.headers()["next-action"]) {
        await new Promise<void>(() => {});
        return;
      }
      await r.continue();
    },
  );
}

async function llenarAlerta(page: Page) {
  const porPasos = await abrirFormulario(page);
  await page.getByLabel("Descríbelo en tus palabras").fill("escritorios");
  if (porPasos) {
    await page.getByRole("button", { name: /^Siguiente/ }).click();
  }
  await page.getByRole("checkbox", { name: "Todo el país" }).check();
  if (porPasos) {
    await page.getByRole("button", { name: /^Siguiente/ }).click();
  }
  await page.getByLabel("Tu correo").fill("uno@example.com");
}

test("si crear la alerta no responde, a los 15 s lo dice", async ({ page }) => {
  await llenarAlerta(page);
  await colgarAccion(page, "/oportunidades/alerta");
  await page.getByRole("button", { name: "Guardar alerta" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "tardando" }),
  ).toHaveText(AVISO_TARDANZA_FORMULARIO, { timeout: 20_000 });
});

test("si reenviar el enlace no responde, a los 15 s lo dice", async ({
  page,
}) => {
  await llenarAlerta(page);
  await page.getByRole("button", { name: "Guardar alerta" }).click();
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Ir a tu bandeja" }).click();
  await esperarHidratacion(page, "button.lnk");
  await colgarAccion(page, "/oportunidades");
  await page.getByRole("button", { name: "Reenviar enlace" }).click();
  const aviso = page.getByRole("alert").filter({ hasText: "tardando" });
  await expect(aviso).toHaveText(AVISO_TARDANZA, { timeout: 20_000 });
  const region = page.locator('[role="status"]', { has: aviso });
  await expect(region).toHaveCount(0);
});

test("si cambiar los enlaces no responde, a los 15 s lo dice", async ({
  page,
}) => {
  await llenarAlerta(page);
  await page.getByRole("button", { name: "Guardar alerta" }).click();
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeVisible();
  const archivos = await readdir(CORREOS);
  const html = await readFile(join(CORREOS, archivos[0]!), "utf8");
  const enlace = /href="([^"]+\/alertas\/confirmar\?t=[^"]+)"/.exec(html)![1]!;
  await page.goto(enlace.replace(/^https?:\/\/[^/]+/, ""));
  await esperarHidratacion(page, "form");
  await page.getByRole("button", { name: "Confirmar mi correo" }).click();
  await page.getByRole("link", { name: "Editar esta alerta" }).click();
  await esperarHidratacion(page, "form");
  await colgarAccion(page, "/oportunidades/alerta/editar");
  await page.getByRole("button", { name: "Cambiar mis enlaces" }).click();
  await page.getByRole("button", { name: "Sí, cambiar mis enlaces" }).click();
  const aviso = page.getByRole("alert").filter({ hasText: "tardando" });
  await expect(aviso).toHaveText(AVISO_TARDANZA, { timeout: 20_000 });
  const region = page.locator('[role="status"]', { has: aviso });
  await expect(region).toHaveCount(0);
});
