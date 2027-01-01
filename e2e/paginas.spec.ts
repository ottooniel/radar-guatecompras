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

/** En cuanto se ve la página 2, y antes de que se oiga, vuelve a la 1. */
const volverDesdeLa2 = (page: Page, con: "Atrás" | "Anterior") =>
  page.evaluate((conAtras) => {
    const numero = document.querySelector(".pag-n")!;
    new MutationObserver((_, vigia) => {
      if (numero.textContent!.startsWith("Página 2 ")) {
        vigia.disconnect();
        if (conAtras) {
          history.back();
        } else {
          document.querySelector<HTMLElement>(".pag-b a")!.click();
        }
      }
    }).observe(numero, { childList: true, subtree: true, characterData: true });
  }, con === "Atrás");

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

  test(`${vista}: quien vuelve antes del aviso oye en qué página quedó`, async ({
    page,
  }) => {
    await abrir(page, ruta);
    const primera = `Página 1 de ${paginas}`;
    await seOye(
      page,
      () => siguiente(page).press("Enter"),
      `Página 2 de ${paginas}`,
    );
    await seOye(page, () => anterior(page).press("Enter"), primera);
    // La región ya decía «Página 1»: tiene que volver a decirlo.
    await volverDesdeLa2(page, "Atrás");
    await seOye(page, () => siguiente(page).press("Enter"), primera);
  });

  test(`${vista}: con otra página en camino, la anterior no se dice a medias`, async ({
    page,
  }) => {
    await abrir(page, ruta);
    // Mientras llega la 1, la lista tiene aria-busy.
    await page.route(/_rsc=/, async (pedido) => {
      if (!pedido.request().url().includes("pagina=2")) {
        await new Promise((listo) => setTimeout(listo, 600));
      }
      await pedido.continue();
    });
    await volverDesdeLa2(page, "Anterior");
    await seOye(
      page,
      () => siguiente(page).press("Enter"),
      `Página 1 de ${paginas}`,
    );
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

const pestanaActiva = (page: Page) =>
  page.locator('nav.tabs [aria-current="page"]');

/** Retiene lo que pide el cliente, para mover el foco mientras carga. */
const lento = (page: Page) =>
  page.route(/_rsc=/, async (pedido) => {
    await new Promise((listo) => setTimeout(listo, 600));
    await pedido.continue();
  });

for (const [nombre, ruta, enlace] of [
  ["Siguiente", "/oportunidades", siguiente],
  ["Anterior", "/oportunidades?pagina=2", anterior],
] as const) {
  test(`«${nombre}» con texto sin enviar no pierde el foco (#132)`, async ({
    page,
  }) => {
    const producto = page.getByLabel("Producto, servicio o NOG");
    // Los resultados caben en una página: el paginador se quita.
    await abrir(page, ruta);
    await producto.fill("mejoramiento");
    await seOye(
      page,
      () => enlace(page).press("Enter"),
      "5 concursos abiertos con «mejoramiento» en todo el país.",
    );
    await expect(page.locator(".pag")).toHaveCount(0);
    await expect(pestanaActiva(page)).toBeFocused();

    // No caben: el foco sigue en el paginador, aunque ya no lleve a ningún lado.
    await abrir(page, ruta);
    await page.getByText("Más filtros").click();
    await page.getByLabel(/Sin estas palabras/).fill("zzzxq");
    await enlace(page).press("Enter");
    await expect(page).toHaveURL(/excluir=zzzxq/);
    await expect(page.locator(".pag-n")).toHaveText(/^Página 1 de 2/);
    await expect(enlace(page)).toBeFocused();

    // Quien pasa a otro control mientras carga se queda en él.
    await abrir(page, ruta);
    await lento(page);
    await producto.fill("mejoramiento");
    await enlace(page).press("Enter");
    await page.getByRole("combobox", { name: "Orden" }).focus();
    await expect(page.locator(".pag")).toHaveCount(0);
    await page.waitForTimeout(300);
    await expect(page.getByRole("combobox", { name: "Orden" })).toBeFocused();
  });
}

for (const [vista, ruta, escrito] of [
  ["Análisis", "/analisis?pestana=cercanas&por=20", ""],
  ["Oportunidades", "/oportunidades?q=mejoramiento&por=20", ""],
  ["Oportunidades, con texto sin enviar", "/oportunidades?por=20", "calle"],
] as const) {
  test(`${vista}: si al bajar «Por página» todo cabe, el foco pasa a la pestaña (#131)`, async ({
    page,
  }) => {
    const porPagina = page.getByRole("combobox", { name: "Por página" });
    const elegir = async (con: "teclado" | "ratón") => {
      await page.goto(ruta);
      await esperarHidratacion(page, ".pag button");
      if (escrito !== "") {
        await page.getByLabel("Producto, servicio o NOG").fill(escrito);
      }
      if (con === "teclado") {
        await porPagina.press("1");
        await porPagina.press("Enter");
      } else {
        await porPagina.click();
        await page.getByRole("option", { name: "10", exact: true }).click();
      }
    };
    for (const con of ["teclado", "ratón"] as const) {
      await elegir(con);
      await expect(page.locator(".pag")).toHaveCount(0);
      await expect(pestanaActiva(page)).toBeFocused();
    }
    // Quien pasa a otro control mientras carga se queda en él.
    await lento(page);
    await elegir("teclado");
    const otra = page.locator("nav.tabs a:not([aria-current])").first();
    await otra.focus();
    await expect(page.locator(".pag")).toHaveCount(0);
    await page.waitForTimeout(300);
    await expect(otra).toBeFocused();
  });
}
