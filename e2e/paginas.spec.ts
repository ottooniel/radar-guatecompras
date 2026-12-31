/**
 * «Página X de Y» al pasar de página, en las dos vistas que usan Paginacion.tsx
 * (#126): se dice una vez, y el foco no se pierde al llegar a un extremo, donde
 * el enlace pulsado deja su lugar a un texto.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { escuchar, seOye } from "./avisos";
import { esperarHidratacion } from "./hidratacion";

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "1440", "no depende del ancho");
});

const siguiente = (page: Page) => page.getByRole("link", { name: "Siguiente" });
const anterior = (page: Page) => page.getByRole("link", { name: "Anterior" });

async function abrir(page: Page, ruta: string) {
  await page.goto(ruta);
  await esperarHidratacion(page, ".pag a");
  await escuchar(page);
}

for (const [vista, ruta, paginas] of [
  ["Análisis", "/analisis?pestana=procesos", 3],
  ["Oportunidades", "/oportunidades", 2],
] as const) {
  test(`${vista}: cada página se anuncia una vez y el foco sigue en el enlace`, async ({
    page,
  }) => {
    await abrir(page, ruta);
    for (let n = 2; n <= paginas; n++) {
      await seOye(
        page,
        () => siguiente(page).press("Enter"),
        `Página ${n} de ${paginas}`,
      );
      await expect(siguiente(page)).toBeFocused();
    }
    // En el extremo ya no lleva a ningún lado, y lo dice.
    await expect(siguiente(page)).toBeDisabled();
    await expect(siguiente(page)).not.toHaveAttribute("href", /.*/);
    const { violations } = await new AxeBuilder({ page })
      .include(".pag")
      .analyze();
    expect(violations).toEqual([]);
    for (let n = paginas - 1; n >= 1; n--) {
      await seOye(
        page,
        () => anterior(page).press("Enter"),
        `Página ${n} de ${paginas}`,
      );
      await expect(anterior(page)).toBeFocused();
    }
    await expect(anterior(page)).toBeDisabled();
  });
}

test("en la carga directa nadie habla ni recibe el foco", async ({ page }) => {
  for (const ruta of [
    "/analisis?q=adquisicion&dias=8-14",
    "/analisis?q=guantes+jeringas",
    "/analisis?pagina=3",
    "/oportunidades?pagina=2",
  ]) {
    await page.goto(ruta);
    await esperarHidratacion(page, "main a");
    await escuchar(page);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.oido)).toEqual([]);
    expect(
      await page.evaluate(() => document.activeElement === document.body),
    ).toBe(true);
  }
});

test("si cambia algo más que la página, «Página X de Y» no suena", async ({
  page,
}) => {
  const paginasOidas = () =>
    page.evaluate(() => window.oido.filter((t) => t.includes("Página")));

  // Análisis: habla solo el aviso del filtro.
  await abrir(page, "/analisis?desde=2026-11&pagina=2");
  await seOye(
    page,
    () => page.getByRole("link", { name: "Quitar filtro Periodo" }).click(),
    "Hay 28 procesos.",
  );
  await expect(page.locator(".pag-n")).toHaveText("Página 1 de 3");
  // Otro tamaño de página, desde la 2.
  await seOye(page, () => siguiente(page).click(), "Página 2 de 3");
  await seOye(page, async () => {
    await page.getByRole("combobox", { name: "Por página" }).click();
    await page.getByRole("option", { name: "20" }).click();
    await expect(page.locator(".pag-n")).toHaveText("Página 1 de 2");
  });

  // Oportunidades: una pestaña y una búsqueda escrita sin enviar.
  await abrir(page, "/oportunidades?pagina=2");
  await page.getByRole("combobox", { name: "Orden" }).click();
  await page.getByRole("option", { name: "Más recientes" }).click();
  await expect(page).toHaveURL(/orden=recientes/);
  await expect(page.locator(".pag-n")).toHaveText(/^Página 1 de/);
  await page.waitForTimeout(500);
  expect(await paginasOidas()).toEqual([]);
});
