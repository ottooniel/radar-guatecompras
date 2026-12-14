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
  await page.goto(ruta);
  await esperarHidratacion(page, "form");
  await revisar(page);
  const control = page.getByRole("button", { name: boton });
  const caja = await control.boundingBox();
  expect(caja!.height).toBeGreaterThanOrEqual(44);
  await control.click();
  await expect(control).toBeHidden();
  await page.screenshot({
    path: test.info().outputPath("pagina.png"),
    fullPage: true,
  });
}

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
