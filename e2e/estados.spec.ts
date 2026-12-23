import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
for (const [nombre, ruta, volver] of [
  ["detalle", "/oportunidades/12345678", "/oportunidades"],
  ["proceso", "/analisis/proceso/12345678", "/analisis"],
] as const) {
  test(`NOG fuera de Radar en ${nombre}: 404, qué pasó y dónde buscarlo`, async ({
    page,
  }, info) => {
    const respuesta = await page.goto(ruta);
    expect(respuesta?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "El NOG 12345678 no está en Radar" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        // El fixture tiene un solo mes cargado.
        "Radar guarda el último mes y carga una vez al día.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Buscarlo en Guatecompras/ }),
    ).toHaveAttribute(
      "href",
      "https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=12345678",
    );
    await expect(
      page.getByRole("link", { name: "Volver", exact: true }),
    ).toHaveAttribute("href", volver);
    await expect(page.locator(".rg .top")).toHaveCount(1);
    const { violations } = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      .analyze();
    expect(violations).toEqual([]);
    await page.screenshot({
      path: `e2e/resultados/capturas/fuera-de-radar-${nombre}-${info.project.name}.png`,
      fullPage: true,
      style: "nextjs-portal { display: none }",
    });
  });
}

for (const [ruta, detalle] of [
  ["/oportunidades?vista=foo", "La pestaña “foo” no existe."],
  ["/analisis?pestana=foo", "La pestaña “foo” no existe."],
] as const) {
  test(`enlace no válido ${ruta}: en palabras de la página`, async ({
    page,
  }) => {
    await page.goto(ruta);
    const alerta = page.getByRole("alert").filter({ hasText: "enlace" });
    await expect(alerta).toContainText("Ese enlace no es válido.");
    await expect(alerta).toContainText(detalle);
    await expect(alerta).not.toContainText(/vista|pestana/);
    const { violations } = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      .analyze();
    expect(violations).toEqual([]);
  });
}

test.describe("sin JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  for (const [ruta, titulo] of [
    ["/analisis", "Analiza compras públicas"],
    ["/oportunidades", "Compras abiertas para tu negocio"],
    ["/oportunidades/25454005", "Detalle de la compra"],
    ["/analisis/proceso/29921414", "Ficha del proceso"],
  ] as const) {
    test(`${ruta} avisa que necesita JavaScript`, async ({ page }) => {
      await page.goto(ruta);
      await expect(page.locator("noscript h1")).toHaveText(titulo);
      // getByText no busca dentro de <noscript>: se toma el párrafo directo.
      const aviso = page.locator("noscript .aviso-js");
      await expect(aviso).toHaveText("Esta página necesita JavaScript.");
      await expect(aviso).toBeVisible();
      // Ni el esqueleto, ni «Cargando…», ni aria-busy quedan a la vista.
      await expect(page.locator(".sk-carga")).toBeHidden();
      await expect(page.getByRole("status")).toHaveCount(0);
    });
  }
  test("una dirección que no existe se ve completa", async ({ page }) => {
    const respuesta = await page.goto("/no-existe");
    expect(respuesta?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "Página no encontrada" }),
    ).toBeVisible();
  });
  test("Inicio no muestra el aviso", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible();
    await expect(
      page.getByText("Esta página necesita JavaScript."),
    ).toHaveCount(0);
  });
});
