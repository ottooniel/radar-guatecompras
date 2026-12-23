/** Las páginas que abren los enlaces del correo de alerta. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { firmar, type Proposito } from "../packages/core/src/tokens";
import { crearCliente } from "../packages/etl/src/postgres";
import { SECRETO, urlBase } from "./entorno";
import { esperarHidratacion } from "./hidratacion";

async function consultar<T>(sql: string): Promise<T[]> {
  const client = crearCliente(urlBase());
  await client.connect();
  try {
    return (await client.query(sql)).rows as T[];
  } finally {
    await client.end();
  }
}

let alerta = "";
let destinatario = "";

test.beforeEach(async () => {
  await consultar(
    "TRUNCATE alertas, alerta_destinatarios, alerta_respuestas, correo_registro CASCADE",
  );
  [{ id: alerta }] = (await consultar<{ id: string }>(
    `INSERT INTO alertas (nombre, palabras, frecuencia, estado)
     VALUES ('insumos de limpieza', '{cloro}', 'diaria', 'activa') RETURNING id`,
  )) as [{ id: string }];
  [{ id: destinatario }] = (await consultar<{ id: string }>(
    `INSERT INTO alerta_destinatarios (alerta_id, email, estado)
     VALUES ('${alerta}', 'ana@example.com', 'confirmado') RETURNING id`,
  )) as [{ id: string }];
});

const token = (proposito: Proposito, id: string) =>
  firmar(SECRETO, proposito, id, new Date(), proposito === "pausar" ? 1 : 0);

async function revisar(page: Page) {
  const { scroll, cliente } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(cliente);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function confirmarCon(page: Page, ruta: string, boton: string) {
  const guardado = () =>
    consultar(
      `SELECT a.estado, a.pausada_hasta, d.estado AS quien, d.confirmado_en,
         (SELECT count(*)::int FROM alerta_respuestas) AS respuestas
       FROM alertas a JOIN alerta_destinatarios d ON d.alerta_id = a.id`,
    );
  const antes = await guardado();
  await page.goto(ruta);
  await esperarHidratacion(page, "form");
  await expect(page.locator(".resumen")).toContainText("cloro");
  for (const ancho of [320, page.viewportSize()!.width]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await revisar(page);
  }
  await foto(page, "antes");
  // Abrir el enlace no cambia nada: los antivirus los abren.
  expect(await guardado()).toEqual(antes);
  const control = page.getByRole("button", { name: boton });
  const caja = await control.boundingBox();
  expect(caja!.height).toBeGreaterThanOrEqual(44);
  await control.click();
  await expect(page.locator(".alerta-correo form")).toHaveCount(0);
  await foto(page, "despues");
}

const foto = (page: Page, cuando: string) =>
  page.screenshot({
    path: `e2e/resultados/capturas/correo-${test.info().title.replaceAll(" ", "-")}-${cuando}-${test.info().project.name}.png`,
    fullPage: true,
    style: "nextjs-portal { display: none }",
  });

const titulo = (page: Page) => page.getByRole("heading", { level: 1 });

test("responder desde el correo", async ({ page }) => {
  const [{ nog }] = (await consultar<{ nog: string }>(
    "SELECT nog::text AS nog FROM tenders WHERE tipo_numero = 'NOG' LIMIT 1",
  )) as [{ nog: string }];
  await consultar(
    `INSERT INTO alerta_envios (alerta_id, nog) VALUES ('${alerta}', ${nog})`,
  );
  await confirmarCon(
    page,
    `/alertas/respuesta?t=${token("responder", destinatario)}&nog=${nog}&r=si`,
    "Sí, me sirve",
  );
  await expect(titulo(page)).toHaveText("Gracias.");
  await expect(
    page.getByText("Nos ayuda a mejorar tus avisos. No oculta ninguna compra."),
  ).toBeVisible();
  await expect(titulo(page)).toBeFocused();
  await revisar(page);
  expect(await consultar("SELECT respuesta FROM alerta_respuestas")).toEqual([
    { respuesta: "si" },
  ]);
});

test("pausar una semana", async ({ page }) => {
  await confirmarCon(
    page,
    `/alertas/pausar?t=${token("pausar", alerta)}`,
    "Pausar una semana",
  );
  await expect(titulo(page)).toContainText("Alerta pausada hasta el");
  await revisar(page);
  expect(await consultar("SELECT estado FROM alertas")).toEqual([
    { estado: "pausada" },
  ]);
});

test("dejar de recibir", async ({ page }) => {
  await confirmarCon(
    page,
    `/alertas/baja?t=${token("baja", destinatario)}`,
    "Dejar de recibir",
  );
  await expect(titulo(page)).toHaveText(
    "Ya no te escribiremos sobre esta alerta.",
  );
  await revisar(page);
  expect(await consultar("SELECT estado FROM alertas")).toEqual([
    { estado: "baja" },
  ]);
});

test("confirmar", async ({ page }) => {
  await consultar(
    "UPDATE alerta_destinatarios SET estado = 'pendiente'; UPDATE alertas SET estado = 'pendiente'",
  );
  const [{ id: otro }] = (await consultar<{ id: string }>(
    `INSERT INTO alerta_destinatarios (alerta_id, email, estado, creado_en)
     VALUES ('${alerta}', 'beto@example.com', 'pendiente', now() + interval '1 minute')
     RETURNING id`,
  )) as [{ id: string }];
  // No es quien la creó: se queda en la página, sin enlace para editar.
  await confirmarCon(
    page,
    `/alertas/confirmar?t=${token("confirmar", otro)}`,
    "Confirmar mi correo",
  );
  await expect(titulo(page)).toHaveText("Correo confirmado");
  await expect(titulo(page)).toBeFocused();
  await revisar(page);
  expect(
    await consultar(
      "SELECT estado FROM alerta_destinatarios WHERE email = 'beto@example.com'",
    ),
  ).toEqual([{ estado: "confirmado" }]);
  await page.goto(`/alertas/confirmar?t=${token("confirmar", otro)}`);
  await expect(titulo(page)).toHaveText("Este correo ya estaba confirmado.");
  await page.goto("/alertas/confirmar?t=basura");
  await expect(titulo(page)).toHaveText("No pudimos abrir este enlace");
  await expect(
    page.getByRole("link", { name: "Crear una alerta nueva" }),
  ).toBeVisible();
  await revisar(page);
});

test("un enlace que ya no sirve", async ({ page }) => {
  const respuesta = await page.goto("/alertas/baja?t=basura");
  expect(respuesta!.status()).toBe(200);
  await expect(titulo(page)).toHaveText("Este enlace ya no sirve");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
  await revisar(page);
});
