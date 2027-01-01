import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { crearCliente } from "../packages/etl/src/postgres";
import {
  MODALIDADES,
  MODALIDADES_CHICAS,
  VALORES_MODALIDAD,
} from "../packages/core/src/modalidades";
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

async function abrirFormulario(page: Page, ruta = "/oportunidades/alerta") {
  await page.goto(ruta);
  await esperarHidratacion(page, "form.frm");
}

const vendo = (page: Page) => page.getByLabel("¿Qué vendes?");
const guardar = (page: Page) =>
  page.getByRole("button", { name: /^(Crear alerta|Guardar cambios)$/ });
const etiquetas = (page: Page) =>
  page.getByRole("list", { name: "Palabras de lo que vendes" });
const paso = (page: Page, nombre: string | RegExp) =>
  page.getByRole("group", { name: nombre });
const opciones = (page: Page) => page.locator("details.mas-op");
const foto = (page: Page, nombre: string, proyecto: string) =>
  page.screenshot({
    path: `e2e/resultados/capturas/alerta-${nombre}-${proyecto}.png`,
    fullPage: true,
    style: "nextjs-portal { display: none }",
  });
const axe = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).exclude("nextjs-portal").analyze())
      .violations,
  ).toEqual([]);

test("con solo qué vendes y un correo: diaria, todo el país, directa y cotización", async ({
  page,
}, info) => {
  await abrirFormulario(page);
  await expect(opciones(page)).not.toHaveAttribute("open");
  const departamentos = paso(page, "Departamento del comprador");
  const ayuda =
    "Es el de la entidad que compra. El lugar de entrega puede ser otro: confírmalo en las bases.";
  await expect(departamentos.getByText(ayuda)).toBeVisible();
  await expect(departamentos).toHaveAccessibleDescription(ayuda);
  await expect(casilla(page, /^Compra directa/)).toBeChecked();
  await expect(casilla(page, "Cotización")).toBeChecked();
  await expect(casilla(page, "Licitación pública")).not.toBeChecked();
  for (const control of await page
    .locator("form.frm :is(button, summary, .radio, .opcion):visible")
    .all()) {
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await foto(page, "vacio", info.project.name);
  for (const ancho of [320, page.viewportSize()!.width]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await sinDesborde(page);
  }
  await axe(page);
  await vendo(page).fill("escritorios");
  await page.getByLabel("Tu correo").fill("uno@example.com");
  await guardar(page).click();
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeVisible();
  expect(
    await consultar(
      `SELECT palabras, excluir, departamentos, rubros, unidades, frecuencia,
         cardinality(modalidades) AS n FROM alertas`,
    ),
  ).toEqual([
    {
      palabras: ["escritorios"],
      excluir: [],
      departamentos: [],
      rubros: [],
      unidades: [],
      frecuencia: "diaria",
      n: 2,
    },
  ]);
});

test("solo palabras comunes: dice por qué no se crea, hasta que se cambian", async ({
  page,
}) => {
  await abrirFormulario(page, "/oportunidades/alerta?q=de%20la");
  await expect(etiquetas(page).getByRole("listitem")).toHaveCount(0);
  await vendo(page).fill("de la");
  await vendo(page).press("Enter");
  await page.getByLabel("Tu correo").fill("uno@example.com");
  const mensaje = "Escribe un producto o servicio, por ejemplo «escritorios»";
  await expect(page.locator(".pv-vacia")).toContainText(mensaje);
  await expect(page.locator(".pv")).not.toContainText(
    "Puedes crear la alerta igual",
  );
  await expect(page.locator(".mini")).toHaveCount(0);
  await guardar(page).click();
  const error = page.locator("#err-palabras");
  await expect(error).toContainText(mensaje);
  await vendo(page).fill("cloro");
  await vendo(page).press("Enter");
  await expect(error).toHaveCount(0);
  await expect(page.locator(".pv-n")).toBeVisible();
  await expect(page.locator(".pv")).not.toContainText(mensaje);
});

test("al editar también avisa antes de guardar una consulta sin palabras buscables", async ({
  page,
}) => {
  await llenarAlerta(page);
  await guardar(page).click();
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeVisible();
  const [alerta] = await consultar<{ id: string; version: number }>(
    "SELECT id, enlaces_version AS version FROM alertas",
  );
  const token = firmar(
    SECRETO,
    "editar",
    alerta!.id,
    new Date(),
    alerta!.version,
  );
  await abrirFormulario(page, `/oportunidades/alerta/editar?t=${token}`);
  await etiquetas(page).getByRole("button").click();
  await vendo(page).fill("de la");
  await expect(page.locator(".pv-vacia")).toContainText(
    "Escribe un producto o servicio",
  );
  await expect(page.locator(".pv")).not.toContainText(
    "Puedes guardar los cambios igual",
  );
  await guardar(page).click();
  await expect(page.locator("#err-palabras")).toContainText(
    "Escribe un producto o servicio",
  );
  expect(await consultar("SELECT palabras FROM alertas")).toEqual([
    { palabras: ["escritorios"] },
  ]);
});

test("desde una búsqueda la caja llega escrita, y manda lo que se edita", async ({
  page,
}, info) => {
  await page.goto("/oportunidades?q=cloro%2C%20escobas");
  await page
    .getByRole("link", { name: "Crear alerta por correo", exact: true })
    .click();
  await esperarHidratacion(page, "form.frm");
  await expect(etiquetas(page).getByRole("listitem")).toHaveText([
    "cloro",
    "escobas",
  ]);
  await expect(page.locator(".pv-n")).toContainText(/\d/);
  await page.getByRole("button", { name: "Quitar escobas" }).click();
  await expect(vendo(page)).toBeFocused();
  await page.getByLabel("Tu correo").fill("uno@example.com");
  await guardar(page).click();
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeVisible();
  expect(await consultar("SELECT palabras FROM alertas")).toEqual([
    { palabras: ["cloro"] },
  ]);

  // Con compras en el fixture, para ver la vista previa llena.
  await abrirFormulario(
    page,
    "/oportunidades/alerta?q=mantenimiento%2C%20escritorios",
  );
  await expect(etiquetas(page).getByRole("listitem")).toHaveText([
    "mantenimiento",
    "escritorios",
  ]);
  await expect(page.locator(".pv li").first()).toBeAttached();
  await sinDesborde(page);
  await foto(page, "con-palabras", info.project.name);
});

for (const ruta of ["/oportunidades/alerta", "/oportunidades/alerta?q=cloro"]) {
  test(`lo escrito antes de que cargue se queda: ${ruta}`, async ({ page }) => {
    await page.route(/\.js(\?|$)/, async (r) => {
      await new Promise((listo) => setTimeout(listo, 2_000));
      await r.continue();
    });
    const pedidas: string[][] = [];
    page.on("request", (r) => {
      if (r.url().endsWith("/oportunidades/alerta/vista")) {
        pedidas.push((r.postDataJSON() as { palabras: string[] }).palabras);
      }
    });
    await page.goto(ruta, { waitUntil: "commit" });
    await vendo(page).fill("sillas");
    await page.getByLabel("Tu correo").fill("x@y.com");
    // Si ya cargó, la prueba no prueba nada.
    expect(
      await page
        .locator("form.frm")
        .evaluate((el) =>
          Object.keys(el).some((clave) => clave.startsWith("__reactFiber")),
        ),
    ).toBe(false);
    await esperarHidratacion(page, "form.frm");
    await expect.poll(() => pedidas).toEqual([["sillas"]]);
    await expect(vendo(page)).toHaveValue("sillas");
    await expect(page.getByLabel("Tu correo")).toHaveValue("x@y.com");
    await guardar(page).click();
    await expect(
      page.getByRole("heading", { name: "Revisa tu correo" }),
    ).toBeVisible();
    await expect(page.getByText("Escribe tu correo.")).toHaveCount(0);
    expect(await consultar("SELECT palabras FROM alertas")).toEqual([
      { palabras: ["sillas"] },
    ]);
  });
}

test("errores: marcan el campo, llevan el foco y se quitan al corregir", async ({
  page,
}) => {
  await abrirFormulario(page);
  await guardar(page).click();
  const texto = vendo(page);
  const correo = page.getByLabel("Tu correo");
  await expect(texto).toHaveAttribute("aria-invalid", "true");
  await expect(texto).toBeFocused();
  await expect(texto).toHaveAccessibleDescription(/Agrega al menos una/);
  await expect(correo).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#err-palabras")).toHaveCSS(
    "border-left",
    "3px solid rgb(22, 27, 34)",
  );
  await sinDesborde(page);

  // Corregir uno no toca el otro, y borrarlo otra vez no lo vuelve a marcar.
  await texto.fill("escritorios");
  await expect(texto).not.toHaveAttribute("aria-invalid");
  await expect(correo).toHaveAttribute("aria-invalid", "true");
  await texto.fill("");
  await expect(texto).not.toHaveAttribute("aria-invalid");
  await texto.fill("escritorios");

  await correo.fill("uno");
  await expect(correo).not.toHaveAttribute("aria-invalid");
  await guardar(page).click();
  await expect(correo).toBeFocused();
  await expect(correo).toHaveAccessibleDescription(/Revisa el correo/);
  await correo.fill("uno@example");
  await expect(correo).toHaveAttribute("aria-invalid", "true");
  await correo.fill("uno@example.com");
  await expect(correo).not.toHaveAttribute("aria-invalid");
  await expect(texto).toHaveValue("escritorios");
  expect(await consultar("SELECT 1 FROM alertas")).toHaveLength(0);
});

/** Lo que lleva `aria-invalid` y, si es otra, la caja que se marca. */
const MARCADOS: [string, string?][] = [
  ["#vendo", ".palabras:has(#vendo)"],
  ["#excluir", ".palabras:has(#excluir)"],
  [".paso:has(.deps)"],
  [".paso:has(.mas-op)"],
  [".fld:has(.rubros)"],
  [".fld:has(#unidades)"],
  [".paso:has([name=frecuencia])"],
  ["#mail-0"],
];

test("el borde del error no mueve nada y el foco se ve aparte", async ({
  page,
}) => {
  await abrirFormulario(page);
  await page.getByRole("radio", { name: /^Elegir departamentos/ }).check();
  await opciones(page).locator(":scope > summary").click();
  // Todo menos las cajas que se marcan y los íconos: la flecha gira al abrir.
  const lugares = () =>
    page
      .locator("form.frm :not(.paso, .fld, .palabras, .in, svg, path)")
      .evaluateAll((todos) =>
        todos.map((el) => JSON.stringify(el.getBoundingClientRect())),
      );
  // Con el teclado, para que el foco se vea también en los grupos.
  await page.keyboard.press("Tab");
  for (const forcedColors of ["none", "active"] as const) {
    await page.emulateMedia({ forcedColors });
    const antes = await lugares();
    // Se van sumando: dos pasos seguidos con error también se ven completos.
    for (const [campo, caja = campo] of MARCADOS) {
      const donde = `${campo}, colores forzados: ${forcedColors}`;
      // Por DOM: la página no deja pasarse del tope de rubros ni de unidades.
      await page
        .locator(campo)
        .evaluate((el) => el.setAttribute("aria-invalid", "true"));
      expect(await lugares(), donde).toEqual(antes);
      await sinDesborde(page);
      const marca = await page.locator(campo).evaluate((el, sel) => {
        (el as HTMLElement).focus({ preventScroll: true });
        const { border, outline, outlineOffset } = getComputedStyle(
          document.querySelector(sel)!,
        );
        return { border, outline, outlineOffset };
      }, caja);
      expect(marca, donde).toEqual({
        border:
          forcedColors === "none"
            ? "2px solid rgb(22, 27, 34)"
            : expect.stringMatching(/^2px solid/),
        outline:
          forcedColors === "none"
            ? "3px solid rgb(11, 93, 77)"
            : expect.stringMatching(/^3px solid/),
        outlineOffset: "2px",
      });
    }
    for (const [campo] of MARCADOS) {
      await page
        .locator(campo)
        .evaluate((el) => el.removeAttribute("aria-invalid"));
    }
  }
});

test("con menos movimiento, la flecha de las opciones no se anima", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await abrirFormulario(page);
  await expect(opciones(page).locator(":scope > summary > svg")).toHaveCSS(
    "transition-duration",
    "0s",
  );
});

test("una frase larga de la bandeja se previsualiza y se guarda entera", async ({
  page,
}) => {
  const frase = "mantenimiento correctivo de equipo de aire acondicionado";
  await abrirFormulario(
    page,
    "/oportunidades/alerta?q=" + encodeURIComponent(frase),
  );
  await expect(etiquetas(page).getByRole("listitem")).toHaveText([frase]);
  await expect(
    page.locator(".pv-vacia").getByText(/Puedes crear la alerta igual/),
  ).toBeVisible();
  await sinDesborde(page);
  await page.getByLabel("Tu correo").fill("uno@example.com");
  await guardar(page).click();
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeVisible();
  expect(await consultar("SELECT palabras FROM alertas")).toEqual([
    { palabras: [frase] },
  ]);
});

const SIMBOLOS =
  "usa solo letras, números, espacios, comas, apóstrofos y guiones.";
for (const [escrito, motivo] of [
  [
    "mantenimiento correctivo de equipo de aire acondicionado".repeat(4),
    "Acorta «mantenimiento correctivo de…»: cada producto admite hasta 200 caracteres.",
  ],
  ["A/C", `Revisa «A/C»: ${SIMBOLOS}`],
  ["tubo 2.5 pulgadas", `Revisa «tubo 2.5 pulgadas»: ${SIMBOLOS}`],
] as const) {
  test(`«${escrito}» dice por qué no vale, sin pedir la vista previa`, async ({
    page,
  }) => {
    let pedidas = 0;
    page.on("request", (r) => {
      pedidas += r.url().endsWith("/oportunidades/alerta/vista") ? 1 : 0;
    });
    await abrirFormulario(page);
    await vendo(page).fill(escrito);
    await page.getByLabel("Tu correo").fill("uno@example.com");
    await expect(page.locator(".pv").getByText(motivo)).toBeVisible();
    await expect(page.locator("#err-palabras")).toHaveCount(0);
    // La consulta sale 400 ms después de escribir.
    await page.waitForTimeout(800);
    expect(pedidas).toBe(0);
    await guardar(page).click();
    await expect(page.locator("#err-palabras")).toHaveText(motivo);
    await expect(vendo(page)).toBeFocused();
    await expect(page.getByText(/Puedes crear la alerta igual/)).toHaveCount(0);
    await sinDesborde(page);
    expect(await consultar("SELECT 1 FROM alertas")).toHaveLength(0);
  });
}

test("sin departamento o con un correo repetido, el foco va al que falla", async ({
  page,
}, info) => {
  await abrirFormulario(page);
  await vendo(page).fill("escritorios");
  await page.getByLabel("Tu correo").fill("uno@example.com");
  await page.getByRole("radio", { name: /^Elegir departamentos/ }).check();
  await guardar(page).click();
  const deps = paso(page, "Departamento del comprador");
  await expect(deps).toHaveAttribute("aria-invalid", "true");
  await expect(deps).toBeFocused();
  await sinDesborde(page);
  await foto(page, "error", info.project.name);
  await axe(page);
  await page.getByRole("checkbox", { name: "Guatemala" }).check();
  await expect(deps).not.toHaveAttribute("aria-invalid");
  await expect(page.getByText(/^Elige al menos un departamento o/)).toHaveCount(
    0,
  );

  // Un correo repetido: falla el segundo.
  await page.getByRole("button", { name: "Agregar otro correo" }).click();
  await page.getByLabel("Correo 2", { exact: true }).fill("uno@example.com");
  await guardar(page).click();
  await expect(page.getByLabel("Correo 2", { exact: true })).toBeFocused();
  await expect(
    page.getByLabel("Correo 2", { exact: true }),
  ).toHaveAccessibleDescription(/Hay un correo repetido/);
  await expect(page.getByLabel("Tu correo")).not.toHaveAttribute(
    "aria-invalid",
  );
  await page.getByLabel("Correo 2", { exact: true }).fill("dos@example.com");
  await expect(page.getByText(/Hay un correo repetido/)).toHaveCount(0);
  expect(await consultar("SELECT 1 FROM alertas")).toHaveLength(0);
});

test("sin modalidades: el error se quita al marcar una, sin guardar", async ({
  page,
}) => {
  await abrirFormulario(page);
  await vendo(page).fill("escritorios");
  await page.getByLabel("Tu correo").fill("uno@example.com");
  await casilla(page, "Compra directa con oferta electrónica").uncheck();
  await casilla(page, "Cotización").uncheck();
  const grupo = paso(page, "Qué concursos");
  await guardar(page).click();
  await expect(grupo).toBeFocused();
  await expect(grupo).toHaveAttribute("aria-invalid", "true");
  const mensaje = page.getByText("Elige al menos una modalidad.");
  await expect(mensaje).toBeVisible();
  await casilla(page, "Cotización").check();
  await expect(mensaje).toHaveCount(0);
  await expect(grupo).not.toHaveAttribute("aria-invalid");
  expect(await consultar("SELECT 1 FROM alertas")).toHaveLength(0);
});

test("editar no pierde nada", async ({ page }, info) => {
  await llenarAlerta(page);
  await guardar(page).click();
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeVisible();
  const campos =
    "palabras, excluir, departamentos, rubros, unidades, modalidades, frecuencia";
  // Una frase con «y» se podía guardar entera con «Agregar palabra».
  const [alerta] = await consultar<{ id: string; version: number }>(
    `UPDATE alertas SET palabras = '{cloro,"agua y jabón"}', excluir = '{piscina}',
       departamentos = '{Guatemala,Petén}', modalidades = '{Cotización%}',
       frecuencia = 'semanal'
     RETURNING id, enlaces_version AS version`,
  );
  const antes = await consultar(`SELECT ${campos} FROM alertas`);
  const token = firmar(
    SECRETO,
    "editar",
    alerta!.id,
    new Date(),
    alerta!.version,
  );
  await abrirFormulario(page, `/oportunidades/alerta/editar?t=${token}`);
  await expect(etiquetas(page).getByRole("listitem")).toHaveText([
    "cloro",
    "agua y jabón",
  ]);
  await expect(page.getByRole("checkbox", { name: "Petén" })).toBeChecked();
  await expect(
    page.getByRole("button", { name: "Quitar piscina" }),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Semanal/ })).toBeChecked();
  await sinDesborde(page);
  await expect(page.locator(".pv-n")).toBeAttached();
  await foto(page, "editar", info.project.name);
  await axe(page);
  await guardar(page).click();
  await expect(
    page.getByRole("heading", { name: "Guardamos los cambios" }),
  ).toBeVisible();
  expect(await consultar(`SELECT ${campos} FROM alertas`)).toEqual(antes);
});

test("crear con el teclado, confirmar y responder", async ({ page }, info) => {
  await abrirFormulario(page);

  await tabHasta(page, "¿Qué vendes?", "textbox");
  // Coma y Enter hacen una etiqueta; Retroceso quita la última.
  await page.keyboard.type("mantenimiento, escobas");
  await page.keyboard.press("Enter");
  await expect(etiquetas(page).getByRole("listitem")).toHaveCount(2);
  await page.keyboard.press("Backspace");
  await expect(etiquetas(page).getByRole("listitem")).toHaveCount(1);
  await page.keyboard.type("escritorios");
  await tabHasta(page, "Todo el país", "radio");
  await page.keyboard.press("ArrowDown");
  await tabHasta(page, "Guatemala", "checkbox");
  await page.keyboard.press("Space");
  await opciones(page).locator(":scope > summary").focus();
  await page.keyboard.press("Enter");
  await expect(opciones(page)).toHaveAttribute("open");
  await tabHasta(page, "Otros tipos de bienes o servicios", "checkbox");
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

  await tabHasta(page, "Tu correo", "textbox");
  await page.keyboard.type("Uno@example.com");
  await tabHasta(page, "Agregar otro correo", "button");
  await page.keyboard.press("Enter");
  await tabHasta(page, "Correo 2", "textbox");
  await page.keyboard.type("dos@example.com");

  await expect(
    page.locator(".pv").getByText(/^Te habrían llegado/),
  ).toContainText(/\d+ concursos? en 30 días/);
  await sinDesborde(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: info.outputPath("alerta.png"),
    fullPage: true,
  });

  await tabHasta(page, "Crear alerta", "button");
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
  await expect(
    page.getByText("Departamento del comprador", { exact: true }),
  ).toBeVisible();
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

const casilla = (page: Page, name: string | RegExp) =>
  paso(page, "Qué concursos").getByRole("checkbox", { name });
const DIARIO =
  "Las compras directas suelen cerrar en 2 o 3 días. Por eso este aviso es diario: revísalo el mismo día, porque puede quedar solo uno para ofertar.";

test("con compra directa el aviso es diario; sin ella se puede semanal", async ({
  page,
}) => {
  await abrirFormulario(page);
  await vendo(page).fill("escritorios");
  const directa = casilla(page, "Compra directa con oferta electrónica");
  await expect(directa).toBeChecked();
  await expect(casilla(page, "Cotización")).toBeChecked();
  await expect(casilla(page, "Licitación pública")).not.toBeChecked();
  await expect(casilla(page, "Subasta electrónica inversa")).not.toBeChecked();
  const semanal = page.getByRole("radio", { name: /^Semanal/ });
  await expect(page.getByText(DIARIO)).toBeVisible();
  await expect(semanal).toBeDisabled();
  await sinDesborde(page);
  await axe(page);

  await directa.uncheck();
  await expect(page.getByText(DIARIO)).toHaveCount(0);
  await semanal.check();
  await directa.check();
  await expect(page.getByText(DIARIO)).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Diario/ })).toBeChecked();
});

test("una guardada como «todas» se abre con las cuatro y se guarda igual", async ({
  page,
}) => {
  await llenarAlerta(page);
  await guardar(page).click();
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
  await abrirFormulario(page, `/oportunidades/alerta/editar?t=${token}`);
  const casillas = page.locator('[name="modalidad"]');
  await expect(casillas).toHaveCount(4);
  for (const una of await casillas.all()) {
    await expect(una).toBeChecked();
  }
  await guardar(page).click();
  await expect(
    page.getByRole("heading", { name: "Guardamos los cambios" }),
  ).toBeVisible();
  expect(
    await consultar("SELECT modalidades, frecuencia FROM alertas"),
  ).toEqual([{ modalidades: [], frecuencia: "diaria" }]);
});

async function comprobarModalidades(page: Page, marcadas: readonly string[]) {
  for (const { nombre, valor } of MODALIDADES) {
    await expect(casilla(page, nombre)).toBeChecked({
      checked: marcadas.includes(valor),
    });
  }
}

for (const { ruta, marcadas, captura } of [
  {
    ruta: "/oportunidades",
    marcadas: MODALIDADES_CHICAS,
    captura: "sin-filtros",
  },
  {
    ruta: "/oportunidades?q=mejoramiento",
    marcadas: VALORES_MODALIDAD,
    captura: "todas",
  },
  {
    ruta: "/oportunidades?q=mejoramiento&modalidad=licitacion",
    marcadas: ["licitacion"],
    captura: "solo-licitacion",
  },
]) {
  test(`modalidades de la alerta desde ${ruta}`, async ({ page }, info) => {
    await page.goto(ruta);
    await page.getByRole("link", { name: "Crear alerta por correo" }).click();
    await esperarHidratacion(page, "form.frm");
    await comprobarModalidades(page, marcadas);
    if (ruta.includes("q=")) {
      await expect(etiquetas(page)).toHaveText("mejoramiento");
      await expect(page.locator(".pv-n")).toContainText(/\d/);
    }
    await foto(page, captura, info.project.name);
  });
}

test("modalidades de la alerta desde /oportunidades/32366973", async ({
  page,
}, info) => {
  await page.goto("/oportunidades/32366973");
  // Al aparecer las pestañas se ocultan dos paneles y se mueve el enlace.
  await expect(
    page.getByRole("tablist", { name: "Detalle del concurso" }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page
    .getByRole("link", { name: "Recibir concursos como este por correo" })
    .click();
  await esperarHidratacion(page, "form.frm");
  await comprobarModalidades(page, [...MODALIDADES_CHICAS, "licitacion"]);
  await foto(page, "desde-licitacion", info.project.name);
});

test("al escribir el primer filtro sin buscar, la alerta incluye las cuatro modalidades", async ({
  page,
}) => {
  await page.goto("/oportunidades");
  await esperarHidratacion(page, "form.ord");
  await page.getByLabel("Producto, servicio o NOG").fill("mejoramiento");
  await page.getByRole("link", { name: "Crear alerta por correo" }).click();
  await esperarHidratacion(page, "form.frm");
  await expect(etiquetas(page)).toHaveText("mejoramiento");
  expect(new URL(page.url()).searchParams.getAll("modalidad")).toEqual(
    VALORES_MODALIDAD,
  );
  await comprobarModalidades(page, VALORES_MODALIDAD);
});

test("al borrar el último filtro sin buscar, la alerta vuelve a las dos chicas", async ({
  page,
}) => {
  await page.goto("/oportunidades?q=mejoramiento");
  await esperarHidratacion(page, "form.ord");
  await page.getByLabel("Producto, servicio o NOG").clear();
  await page.getByRole("link", { name: "Crear alerta por correo" }).click();
  await expect(page).toHaveURL(/\/oportunidades\/alerta\?desde=[^&]*$/);
  await comprobarModalidades(page, MODALIDADES_CHICAS);
});

test("desde la bandeja filtrada, la alerta trae la palabra y solo esa modalidad", async ({
  page,
}) => {
  await page.goto("/oportunidades?modalidad=compra-directa&q=medicamentos");
  await page
    .getByRole("link", { name: "Crear alerta por correo", exact: true })
    .click();
  await esperarHidratacion(page, "form.frm");
  await expect(etiquetas(page)).toHaveText("medicamentos");
  await expect(
    casilla(page, "Compra directa con oferta electrónica"),
  ).toBeChecked();
  await expect(casilla(page, "Cotización")).not.toBeChecked();
});

test("desde un concurso, la unidad llega a la vista", async ({ page }) => {
  await page.goto("/oportunidades/29956382");
  await page
    .getByRole("link", { name: "Recibir concursos como este por correo" })
    .click();
  await esperarHidratacion(page, "form.frm");
  await expect(opciones(page)).toHaveAttribute("open");
  const ficha = opciones(page).locator(".toks .tok");
  await expect(ficha).toBeVisible();
  await expect(ficha).toHaveText("DMP Guanagazapa");
  // La lista de resultados la escribe igual.
  await page.getByRole("button", { name: "Quitar DMP Guanagazapa" }).click();
  await page.getByPlaceholder("Busca por nombre").fill("guanagazapa");
  await expect(
    page
      .locator(".sug")
      .getByRole("button", { name: "DMP Guanagazapa", exact: true }),
  ).toBeVisible();
  await sinDesborde(page);

  // Con solo departamento sigue cerrada: ese se ve en el paso 3.
  await abrirFormulario(page, "/oportunidades/alerta?departamento=Petén");
  await expect(opciones(page)).not.toHaveAttribute("open");
  await expect(page.getByRole("checkbox", { name: "Petén" })).toBeVisible();
});

test("sin conexión, «Crear alerta» avisa y no borra lo escrito", async ({
  page,
  context,
}) => {
  await abrirFormulario(page);
  const texto = vendo(page);
  await texto.fill("escritorios");
  const correo = page.getByLabel("Tu correo");
  await correo.fill("uno@example.com");
  await context.setOffline(true);
  await guardar(page).click();
  await expect(page.locator("p.err[role=alert]")).toHaveText(
    "No pudimos conectar. Revisa tu conexión e inténtalo de nuevo.",
  );
  await expect(page.getByText("Radar tardó en responder")).toHaveCount(0);
  await expect(correo).toHaveValue("uno@example.com");
  await expect(texto).toHaveValue("escritorios");
  await context.setOffline(false);
  expect(await consultar("SELECT 1 FROM alertas")).toHaveLength(0);
});

test("vista previa: los mismos concursos que la bandeja, y abren su página", async ({
  page,
  context,
}, info) => {
  await page.goto("/oportunidades?q=mantenimiento&modalidad=cotizacion");
  const nogs = await page
    .locator("[id^='compra-']")
    .evaluateAll((filas) => filas.map((f) => f.id.replace("compra-", "")));
  expect(nogs.length).toBeGreaterThan(0);
  const [{ abiertos }] = (await consultar<{ abiertos: number }>(
    `SELECT count(*)::int AS abiertos FROM tenders
     WHERE status_detail = 'Vigente' AND tipo_numero = 'NOG'
       AND method_detail ILIKE 'Cotización%'
       AND search @@ plainto_tsquery('spanish', 'mantenimiento')
       AND date_published >= '2026-11-24T12:00:00-06:00'::timestamptz - interval '60 days'`,
  )) as [{ abiertos: number }];

  await abrirFormulario(
    page,
    "/oportunidades/alerta?q=mantenimiento&modalidad=cotizacion",
  );
  const enlaces = page.locator(".pv li a");
  await expect(enlaces).toHaveCount(Math.min(nogs.length, 5));
  expect(
    await enlaces.evaluateAll((as) =>
      as.map((a) => a.getAttribute("href")!.split("/").pop()),
    ),
  ).toEqual(nogs.slice(0, 5));
  await expect(page.locator(".pv-n b")).toHaveText(String(abiertos));
  for (const ancho of [320, 390, 768, 1000, 1440]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await sinDesborde(page);
  }
  await page.setViewportSize({
    width: Number(info.project.name),
    height: 900,
  });
  const [concurso] = await Promise.all([
    context.waitForEvent("page"),
    enlaces.first().click(),
  ]);
  await expect(concurso).toHaveURL(new RegExp(`/oportunidades/${nogs[0]}$`));
  await expect(concurso.getByRole("heading", { level: 1 })).toBeVisible();
});

test("la vista previa anuncia una vez, sin mover el foco, y su fallo no impide crear", async ({
  page,
}) => {
  await abrirFormulario(page);
  await page.evaluate(() => {
    const w = window as unknown as { anuncios: string[] };
    w.anuncios = [];
    const region = document.querySelector('.pv [role="status"]')!;
    new MutationObserver(() => w.anuncios.push(region.textContent!)).observe(
      region,
      { childList: true, characterData: true, subtree: true },
    );
  });
  await vendo(page).pressSequentially("mantenimiento");
  await expect(page.locator(".pv-n b")).toHaveText(/\d/);
  await expect(vendo(page)).toBeFocused();
  const anuncios = await page.evaluate(
    () => (window as unknown as { anuncios: string[] }).anuncios,
  );
  expect(new Set(anuncios).size).toBe(1);
  expect(anuncios[0]).toMatch(/hoy\. Te habrían llegado/);

  await page.route("**/oportunidades/alerta/vista", (r) =>
    r.fulfill({ status: 500, body: "{}" }),
  );
  await vendo(page).fill("escritorios");
  await expect(
    page.locator(".pv-vacia").getByText(/Puedes crear la alerta igual/),
  ).toBeVisible();
  await page.getByLabel("Tu correo").fill("uno@example.com");
  await guardar(page).click();
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeFocused();
  expect(await consultar("SELECT palabras FROM alertas")).toEqual([
    { palabras: ["escritorios"] },
  ]);
});

test("si la vista previa falla, «Reintentar» la recupera sin tocar lo escrito", async ({
  page,
}) => {
  const pedidos: (string | null)[] = [];
  await page.route("**/oportunidades/alerta/vista", (r) => {
    pedidos.push(r.request().postData());
    return pedidos.length === 1
      ? r.fulfill({ status: 500, body: "{}" })
      : r.continue();
  });
  await abrirFormulario(page);
  await vendo(page).fill("escobas, mantenimiento");
  await page.getByLabel("Tu correo").fill("uno@example.com");
  const reintentar = page.getByRole("button", { name: "Reintentar" });
  await expect(reintentar).toBeVisible();
  expect((await reintentar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await sinDesborde(page);
  await axe(page);
  await reintentar.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".pv-n b")).toHaveText(/\d/);
  await expect(reintentar).toHaveCount(0);
  await expect(page.locator(".pv")).toBeFocused();
  expect(pedidos).toHaveLength(2);
  expect(pedidos[1]).toBe(pedidos[0]);
  await expect(etiquetas(page).getByRole("listitem")).toHaveText(["escobas"]);
  await expect(vendo(page)).toHaveValue("mantenimiento");
  await expect(page.getByLabel("Tu correo")).toHaveValue("uno@example.com");
});

test("Retroceso sostenido borra lo escrito y conserva las etiquetas", async ({
  page,
}) => {
  await abrirFormulario(page);
  await vendo(page).focus();
  await page.keyboard.type("cloro, escobas, abc");
  const lista = etiquetas(page).getByRole("listitem");
  await expect(lista).toHaveCount(2);
  // Cada «down» sin «up» llega como repetición, igual que la tecla sostenida.
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.down("Backspace");
  }
  await page.keyboard.up("Backspace");
  await expect(vendo(page)).toHaveValue("");
  await expect(lista).toHaveText(["cloro", "escobas"]);
  await page.keyboard.press("Backspace");
  await expect(lista).toHaveText(["cloro"]);
});

test("en otra pestaña, la alerta también lleva lo escrito sin buscar", async ({
  page,
  context,
}) => {
  await page.goto("/oportunidades?q=mejoramiento");
  await esperarHidratacion(page, "form.ord");
  await page.getByLabel("Producto, servicio o NOG").fill("cloro");
  const [otra] = await Promise.all([
    context.waitForEvent("page"),
    page
      .getByRole("link", { name: "Crear alerta por correo" })
      .click({ modifiers: ["ControlOrMeta"] }),
  ]);
  await expect(etiquetas(otra).getByRole("listitem")).toHaveText(["cloro"]);
  await expect(page).toHaveURL(/\/oportunidades\?q=mejoramiento$/);
});

test("cancelar la alerta vuelve a la misma búsqueda o al mismo concurso", async ({
  page,
}) => {
  const busqueda =
    "/oportunidades?q=mejoramiento&departamento=Guatemala&modalidad=cotizacion&vista=todas&orden=recientes";
  const conBusqueda = (url: URL) =>
    url.searchParams.get("q") === "mejoramiento" &&
    url.searchParams.get("departamento") === "Guatemala" &&
    url.searchParams.get("modalidad") === "cotizacion" &&
    url.searchParams.get("orden") === "recientes" &&
    url.pathname === "/oportunidades";
  for (const enlace of ["Cancelar", "Volver a concursos abiertos"]) {
    await page.goto(busqueda);
    await page.getByRole("link", { name: "Crear alerta por correo" }).click();
    await page.getByRole("link", { name: enlace }).click();
    await expect(page).toHaveURL(conBusqueda);
  }
  await page.goto("/oportunidades/32366973?q=mejoramiento&vista=todas");
  // Al hidratar aparecen las pestañas y «Ver título completo», y el enlace se
  // mueve: con las pestañas ya puestas, no vuelve a hacerlo.
  await expect(
    page.getByRole("tablist", { name: "Detalle del concurso" }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page
    .getByRole("link", { name: "Recibir concursos como este por correo" })
    .click();
  await page.getByRole("link", { name: "Volver al concurso" }).click();
  await expect(page).toHaveURL(
    /\/oportunidades\/32366973\?q=mejoramiento&vista=todas$/,
  );
  // Un destino de fuera no se usa.
  for (const desde of ["https://example.com", "//example.com", "/analisis"]) {
    await page.goto(`/oportunidades/alerta?desde=${encodeURIComponent(desde)}`);
    await expect(page.getByRole("link", { name: "Cancelar" })).toHaveAttribute(
      "href",
      "/oportunidades",
    );
  }
});

test("dice cuáles modalidades marcó Radar, solo si no las eligió la búsqueda", async ({
  page,
}) => {
  const nota = page.getByText("Marcamos las dos de montos menores");
  await page.goto("/oportunidades/alerta");
  await expect(nota).toBeVisible();
  await page.goto("/oportunidades/alerta?q=cloro&modalidad=licitacion");
  await expect(etiquetas(page)).toHaveText("cloro");
  await expect(nota).toHaveCount(0);
});

test("la vista previa no atribuye a los productos una frase repartida", async ({
  page,
}) => {
  // «obra» solo está en los títulos y «vial», en los productos.
  for (const [q, texto] of [
    ["obra vial", "En el título o los productos: «obra vial»"],
    ["vial", "En los productos: «vial»"],
  ] as const) {
    await page.goto(`/oportunidades/alerta?q=${encodeURIComponent(q)}`);
    await expect(
      page.locator(".pv li").filter({ hasText: texto }).first(),
    ).toBeVisible();
  }
});

test("la vista previa no atribuye una cifra repartida solo a los productos", async ({
  page,
}) => {
  await page.route("**/oportunidades/alerta/vista", (r) =>
    r.fulfill({
      json: {
        total: 1,
        porSemana: 1,
        abiertos: 1,
        concursos: [
          {
            nog: "32227582",
            titulo: "Lote 5",
            quien: "Municipalidad",
            modalidad: "Cotización",
            cierre: "Hoy",
            iguales: 0,
            enProductos: ["5,000"],
          },
        ],
      },
    }),
  );
  await page.goto("/oportunidades/alerta?q=5%2C000");
  await expect(page.locator(".pv li")).toContainText(
    "En el título o los productos: «5,000»",
  );
});

test("la coma de los miles no parte la frase", async ({ page }) => {
  const lista = etiquetas(page).getByRole("listitem");
  await page.goto("/oportunidades/alerta?q=vitamina+B12+5,000+mcg");
  await expect(lista).toHaveText(["vitamina B12 5,000 mcg"]);
  // Al escribir, la coma espera a saber si es de los miles.
  await vendo(page).focus();
  await page.keyboard.type("ampolla 1,000 mg, guantes talla 8, cloro,");
  await expect(lista).toHaveText([
    "vitamina B12 5,000 mcg",
    "ampolla 1,000 mg",
    "guantes talla 8",
    "cloro",
  ]);
  // En «No te avisamos de», lo que se ve escrito es lo que se guarda.
  const excluir = page.locator("#excluir");
  await excluir.focus();
  await page.keyboard.type("talla 8,10 y 12, suero 5,000 mg");
  await expect(
    page
      .getByRole("list", { name: "Palabras que no quieres recibir" })
      .getByRole("listitem"),
  ).toHaveText(["talla 8", "10 y 12"]);
  await expect(excluir).toHaveValue("suero 5,000 mg");
  await page.getByLabel("Tu correo").fill("uno@example.com");
  await guardar(page).click();
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeVisible();
  expect(await consultar("SELECT excluir FROM alertas")).toEqual([
    { excluir: ["talla 8", "10 y 12", "suero 5,000 mg"] },
  ]);
});

test("una frase con signos llega igual a la alerta y pide revisarla", async ({
  page,
}) => {
  const q = "conector «Y» PVC";
  await page.goto(`/oportunidades?q=${encodeURIComponent(q)}`);
  await page.getByRole("link", { name: "Crear alerta por correo" }).click();
  await expect(etiquetas(page).getByRole("listitem")).toHaveText([q]);
  await expect(page.locator(".pv")).toContainText(`Revisa «${q}»`);
});

test.describe("sin JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("crea con una palabra y un correo, y los errores no borran nada", async ({
    page,
  }) => {
    await page.goto("/oportunidades/alerta");
    await expect(page.getByRole("button", { name: /^Agregar/ })).toHaveCount(0);
    await vendo(page).fill("cloro, escobas");
    await page.getByRole("radio", { name: /^Elegir departamentos/ }).check();
    await page.getByRole("checkbox", { name: "Escuintla" }).check();
    await guardar(page).click();
    await expect(page.getByText("Escribe tu correo.")).toBeVisible();
    await expect(vendo(page)).toHaveValue("cloro, escobas");
    await expect(
      page.getByRole("checkbox", { name: "Escuintla" }),
    ).toBeChecked();
    await page.getByLabel("Tu correo").fill("uno@example.com");
    await vendo(page).fill("de la");
    await guardar(page).click();
    await expect(
      page.getByText("Escribe un producto o servicio"),
    ).toBeVisible();
    await vendo(page).fill("cloro, escobas");
    await guardar(page).click();
    await expect(
      page.getByRole("heading", { name: "Revisa tu correo" }),
    ).toBeVisible();
    expect(
      await consultar(
        "SELECT palabras, departamentos, frecuencia, cardinality(modalidades) AS n FROM alertas",
      ),
    ).toEqual([
      {
        palabras: ["cloro", "escobas"],
        departamentos: ["Escuintla"],
        frecuencia: "diaria",
        n: 2,
      },
    ]);
  });

  test("edita productos y exclusiones hasta el máximo sin truncar", async ({
    page,
  }) => {
    const [alerta] = await consultar<{ id: string; version: number }>(
      `INSERT INTO alertas (nombre, palabras, excluir, departamentos, rubros,
         unidades, modalidades, frecuencia, estado)
       SELECT 'x', array_agg(rpad('producto ' || n, 200, 'x') ORDER BY n),
         array_agg(rpad('excluir ' || n, 200, 'z') ORDER BY n),
         '{}', '{}', '{}', '{Cotización%}', 'diaria', 'activa'
       FROM generate_series(1, 19) AS n
       RETURNING id, enlaces_version AS version`,
    );
    await consultar(`INSERT INTO alerta_destinatarios (alerta_id, email, estado)
       VALUES ('${alerta!.id}', 'uno@example.com', 'confirmado')`);
    const token = firmar(
      SECRETO,
      "editar",
      alerta!.id,
      new Date(),
      alerta!.version,
    );
    await page.goto(`/oportunidades/alerta/editar?t=${token}`);
    const completar = async (
      campo: ReturnType<typeof vendo>,
      ultima: string,
    ) => {
      const texto = (await campo.inputValue()) + ", " + ultima.padEnd(200, "a");
      expect(texto.length).toBe(4038);
      await campo.fill(texto);
      await expect(campo).toHaveValue(texto);
      return texto.split(", ");
    };
    const palabras = await completar(vendo(page), "cloro");
    const excluir = await completar(page.locator("#excluir"), "piscina");
    await guardar(page).click();
    await expect(
      page.getByRole("heading", { name: "Guardamos los cambios" }),
    ).toBeVisible();
    expect(await consultar("SELECT palabras, excluir FROM alertas")).toEqual([
      { palabras, excluir },
    ]);
  });

  test("editar no pierde nada", async ({ page }) => {
    const [alerta] = await consultar<{ id: string; version: number }>(
      `INSERT INTO alertas (nombre, palabras, excluir, departamentos, rubros,
         unidades, modalidades, frecuencia, estado)
       SELECT 'x', '{cloro,"agua y jabón"}', '{"piso y pared"}', '{Petén}',
         '{Rubro que ya no está}', ARRAY[min(unit_gcuc)], '{Cotización%}',
         'semanal', 'activa' FROM tenders
       RETURNING id, enlaces_version AS version`,
    );
    await consultar(
      `INSERT INTO alerta_destinatarios (alerta_id, email, estado)
       VALUES ('${alerta!.id}', 'uno@example.com', 'confirmado')`,
    );
    const campos =
      "palabras, excluir, departamentos, rubros, unidades, modalidades, frecuencia";
    const antes = await consultar(`SELECT ${campos} FROM alertas`);
    const token = firmar(
      SECRETO,
      "editar",
      alerta!.id,
      new Date(),
      alerta!.version,
    );
    await page.goto(`/oportunidades/alerta/editar?t=${token}`);
    await guardar(page).click();
    await expect(
      page.getByRole("heading", { name: "Guardamos los cambios" }),
    ).toBeVisible();
    expect(await consultar(`SELECT ${campos} FROM alertas`)).toEqual(antes);
  });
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
  await abrirFormulario(page);
  await vendo(page).fill("escritorios");
  await page.getByLabel("Tu correo").fill("uno@example.com");
}

test("si crear la alerta no responde, a los 15 s lo dice", async ({ page }) => {
  await llenarAlerta(page);
  await colgarAccion(page, "/oportunidades/alerta");
  await guardar(page).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "tardando" }),
  ).toHaveText(AVISO_TARDANZA_FORMULARIO, { timeout: 20_000 });
});

test("si reenviar el enlace no responde, a los 15 s lo dice", async ({
  page,
}) => {
  await llenarAlerta(page);
  await guardar(page).click();
  await expect(
    page.getByRole("heading", { name: "Revisa tu correo" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Ir a tu bandeja" }).click();
  await esperarHidratacion(page, "button.lnk");
  await colgarAccion(page, "/oportunidades");
  await page.getByRole("button", { name: "Reenviar enlace" }).click();
  const aviso = page.getByRole("alert").filter({ hasText: "tardando" });
  await expect(aviso).toHaveText(AVISO_TARDANZA, { timeout: 20_000 });
  await expect(aviso).toHaveCSS("border-left", "3px solid rgb(22, 27, 34)");
  const region = page.locator('[role="status"]', { has: aviso });
  await expect(region).toHaveCount(0);
});

test("si cambiar los enlaces no responde, a los 15 s lo dice", async ({
  page,
}) => {
  await llenarAlerta(page);
  await guardar(page).click();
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

test("dos pestañas: crear una alerta no borra la de la otra (#107)", async ({
  page: a,
  context,
}, info) => {
  test.skip(info.project.name !== "1440", "no depende del ancho");
  const crear = async (page: Page, palabra: string) => {
    await vendo(page).fill(palabra);
    await page.getByLabel("Tu correo").fill(`${palabra}@example.com`);
    await guardar(page).click();
    await expect(
      page.getByRole("heading", { name: "Revisa tu correo" }),
    ).toBeVisible();
  };
  const tuyas = (page: Page) => page.locator(".alertas .al-n");
  const irABandeja = (page: Page) =>
    page.getByRole("link", { name: "Ir a tu bandeja" }).click();

  await abrirFormulario(a);
  await a.evaluate(() => Object.assign(window, { sinRecargar: true }));
  await crear(a, "escritorios");
  const b = await context.newPage();
  await abrirFormulario(b);
  await crear(b, "sillas");
  await irABandeja(b);
  await expect(tuyas(b)).toHaveCount(2);
  // En A se vuelve al formulario con el historial, sin recargar.
  await irABandeja(a);
  await expect(tuyas(a).first()).toBeVisible();
  await a.goBack();
  await esperarHidratacion(a, "form.frm");
  await crear(a, "cloro");
  expect(await a.evaluate(() => "sinRecargar" in window)).toBe(true);
  expect(
    await b.evaluate(() =>
      (
        JSON.parse(localStorage.getItem("radar:alertas")!) as {
          nombre: string;
        }[]
      ).map((alerta) => alerta.nombre.toLowerCase()),
    ),
  ).toEqual(["cloro", "sillas", "escritorios"]);
  // B se entera sola y lo conserva al recargar.
  await expect(tuyas(b)).toHaveCount(3);
  await b.reload();
  await expect(tuyas(b)).toHaveCount(3);
});
