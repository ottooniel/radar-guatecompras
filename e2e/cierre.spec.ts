/** Cierre publicado (fechas en sembrar.ts; «hoy» es el 24 nov, 12:00 p. m.). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ABIERTA = "/oportunidades/28873629";
const CERRADA = "/oportunidades/30534224";
const LISTA = "/oportunidades?orden=cierre";

async function revisar(page: Page, nombre: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `e2e/resultados/capturas/cierre-${nombre}-${test.info().project.name}.png`,
    fullPage: true,
    style: "nextjs-portal { display: none }",
  });
  const { violations } = await new AxeBuilder({ page })
    .exclude("nextjs-portal")
    .analyze();
  expect(violations).toEqual([]);
  // A 320 solo se mide una vez, desde el ancho de celular.
  const anchos = test.info().project.name === "390" ? [390, 320] : [null];
  for (const ancho of anchos) {
    if (ancho !== null) {
      await page.setViewportSize({ width: ancho, height: 800 });
    }
    const { scroll, cliente } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      cliente: document.documentElement.clientWidth,
    }));
    expect(scroll, `${ancho ?? "ancho del proyecto"}`).toBeLessThanOrEqual(
      cliente,
    );
  }
}

test("lista: «Cierran pronto» primero, sin la que ya cerró", async ({
  page,
}) => {
  await page.goto(LISTA);
  const filas = page.locator("li.it");
  for (const [i, texto] of [
    /Cierra hoy, 2:00\sp\.\sm\./,
    /Cierra mañana, 8:00\sa\.\sm\./,
    /Cierra el 26 nov, 9:00\sa\.\sm\. · te quedan 2 días/,
    /Fecha de cierre: consúltala en Guatecompras/,
  ].entries()) {
    await expect(filas.nth(i)).toContainText(texto);
  }
  await expect(page.locator("#compra-30534224")).toHaveCount(0);
  await revisar(page, "lista");
});

test("detalle abierto: la fecha arriba y la nota", async ({ page }) => {
  await page.goto(ABIERTA);
  await expect(page.locator(".hd")).toContainText(
    /Abierto, recibe ofertas.*Cierra el 26 nov, 9:00/s,
  );
  await expect(
    page.getByText("confírmala en Guatecompras antes de ofertar"),
  ).toBeVisible();
  await revisar(page, "detalle-abierto");
});

test("detalle cerrado: «Cerró el…» y sin invitar a ofertar", async ({
  page,
}) => {
  await page.goto(CERRADA);
  await expect(page.locator(".hd")).toContainText(/Cerró el 24 nov, 10:00/);
  await expect(page.locator(".hd")).toContainText(
    "Revisa en Guatecompras si hubo prórroga.",
  );
  await expect(page.getByRole("link", { name: /^Ofertar/ })).toHaveCount(0);
  await revisar(page, "detalle-cerrado");
});

for (const [nombre, nog, dice] of [
  ["abierta", "28873629", "Vigente, recibe ofertas."],
  ["cerrada", "30534224", "Vigente en los datos cargados."],
] as const) {
  test(`ficha de Análisis ${nombre}: la fecha en la línea de tiempo`, async ({
    page,
  }) => {
    await page.goto(`/analisis/proceso/${nog}`);
    const linea = page.locator("section", {
      has: page.locator("#h-tl"),
    });
    await expect(linea).toContainText(dice);
    await expect(linea).toContainText("Fecha publicada en los datos abiertos.");
    await revisar(page, `analisis-${nombre}`);
  });
}

test("un grupo que ya cerró lo dice y lleva a todos", async ({ page }) => {
  await page.goto("/oportunidades?grupo=30534224");
  await expect(page.getByText("Estos concursos ya cerraron.")).toBeVisible();
  await revisar(page, "grupo-cerrado");
  await page.getByRole("link", { name: "Ver todos los concursos" }).click();
  await expect(page).not.toHaveURL(/grupo=/);
  await expect(page.locator("li.it").first()).toBeVisible();
});
