import { expect, test } from "@playwright/test";
import { esperarHidratacion } from "./hidratacion";

const INICIO = "/oportunidades?q=mejoramiento&excluir=calle";

for (const [cambio, parametro, valor] of [
  ["modalidad", "modalidad", "cotizacion"],
  ["pestaña", "vista", "nuevas"],
  ["orden", "orden", "recientes"],
] as const) {
  test(`cambiar de ${cambio} aplica lo escrito sin pulsar Buscar`, async ({
    page,
  }, info) => {
    await page.goto(INICIO);
    await esperarHidratacion(page, "form.ord");
    const producto = page.getByLabel("Producto, servicio o NOG");
    const alerta = page.getByRole("link", { name: "Crear alerta por correo" });
    const panel = page.locator("#panel-compras");
    await producto.fill("supervision");
    await page.evaluate(() => window.scrollTo(0, 100));
    await page.route("**/oportunidades?**", async (ruta) => {
      await new Promise((listo) => setTimeout(listo, 800));
      await ruta.continue();
    });
    if (cambio === "modalidad") {
      await page.getByRole("link", { name: /^Cotización/ }).click();
    } else if (cambio === "pestaña") {
      await page.getByRole("link", { name: /^Nuevos/ }).click();
    } else {
      await page.getByRole("combobox", { name: "Orden" }).click();
      await page.getByRole("option", { name: "Más recientes" }).click();
    }
    await expect(panel).toHaveAttribute("aria-busy", "true");
    await expect(page).toHaveURL(
      ({ searchParams }) =>
        searchParams.get("q") === "supervision" &&
        searchParams.get("excluir") === "calle" &&
        searchParams.get(parametro) === valor,
    );
    await expect(panel).not.toHaveAttribute("aria-busy", "true");
    await expect(panel).toContainText("supervision");
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect(producto).toHaveValue("supervision");
    await expect(alerta).toHaveAttribute(
      "href",
      /^\/oportunidades\/alerta\?q=supervision&excluir=calle(?:&|$)/,
    );
    if (cambio === "modalidad") {
      // La cabecera fija no debe tapar el título en la captura completa.
      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: "instant" }),
      );
      await page.screenshot({
        path: `e2e/resultados/capturas/bandeja-escrito-${info.project.name}.png`,
        fullPage: true,
        style: "nextjs-portal { display: none }",
      });
    }

    const destino = page.url();
    await page.goBack();
    await expect(page).toHaveURL(INICIO);
    await expect(producto).toHaveValue("mejoramiento");
    await page.goForward();
    await expect(page).toHaveURL(destino);
    await expect(producto).toHaveValue("supervision");
  });
}

test("crear una alerta también se lleva lo escrito sin buscar", async ({
  page,
}) => {
  await page.goto(INICIO);
  await esperarHidratacion(page, "form.ord");
  await page.getByLabel("Producto, servicio o NOG").fill("supervision");
  await page.getByRole("link", { name: "Crear alerta por correo" }).click();
  await expect(page).toHaveURL(
    /\/oportunidades\/alerta\?q=supervision&excluir=calle(?:&|$)/,
  );
});

test("cambiar de página aplica lo escrito y empieza en la primera", async ({
  page,
}) => {
  const producto = page.getByLabel("Producto, servicio o NOG");
  const paginas = page.getByRole("navigation", { name: "Páginas" });
  const resumen = page.locator("#panel-compras .cuenta");
  const abrir = async (url: string) => {
    await page.goto(url);
    await esperarHidratacion(page, "form.ord");
  };
  const parametros = (url: URL) =>
    ["q", "pagina", "por"].map((clave) => url.searchParams.get(clave));

  // Sin cambios, respeta la página.
  await abrir("/oportunidades");
  await paginas.getByRole("link", { name: "Siguiente" }).click();
  await expect(page).toHaveURL((url) => parametros(url)[1] === "2");

  // Con algo escrito, desde «Anterior».
  await producto.fill("mejoramiento");
  await paginas.getByRole("link", { name: "Anterior" }).click();
  await expect(page).toHaveURL(
    (url) => parametros(url).join() === "mejoramiento,,",
  );
  await expect(resumen).toContainText("mejoramiento");
  await expect(producto).toHaveValue("mejoramiento");
  await expect(
    page.getByRole("link", { name: "Crear alerta por correo" }),
  ).toHaveAttribute("href", /\?q=mejoramiento&/);
  await page.goBack();
  await expect(page).toHaveURL((url) => parametros(url)[1] === "2");
  await expect(producto).toHaveValue("");

  // «Siguiente», que también marca el panel ocupado, y «Por página».
  await abrir("/oportunidades");
  await producto.fill("mejoramiento");
  await page.route("**/oportunidades?**", async (ruta) => {
    await new Promise((listo) => setTimeout(listo, 800));
    await ruta.continue();
  });
  await paginas.getByRole("link", { name: "Siguiente" }).click();
  await expect(page.locator("#panel-compras")).toHaveAttribute(
    "aria-busy",
    "true",
  );
  await expect(page).toHaveURL(
    (url) => parametros(url).join() === "mejoramiento,,",
  );
  await abrir("/oportunidades");
  await producto.fill("mejoramiento");
  await paginas.getByRole("combobox").click();
  await page.getByRole("option", { name: "20" }).click();
  await expect(page).toHaveURL(
    (url) => parametros(url).join() === "mejoramiento,,20",
  );
  await expect(resumen).toContainText("mejoramiento");
});
