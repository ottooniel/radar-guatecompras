import { expect, test } from "@playwright/test";

/** Enlaces de la interfaz v3 que ya circulan: 308 a la vista v4. */
for (const [viejo, nuevo] of [
  ["/proceso/29921414", "/analisis/proceso/29921414"],
  [
    "/?q=cloro&departamento=Guatemala&estado=Vigente&pagina=2",
    "/oportunidades?q=cloro&departamento=Guatemala",
  ],
  [
    "/?q=cloro&departamento=Guatemala&estado=Adjudicado&pagina=2",
    "/analisis?q=cloro&departamento=Guatemala",
  ],
] as const) {
  test(`${viejo} redirige a ${nuevo}`, async ({ request, page }) => {
    const respuesta = await request.get(viejo, { maxRedirects: 0 });
    expect(respuesta.status()).toBe(308);
    const destino = new URL(respuesta.headers().location ?? "", "http://x");
    expect(destino.pathname + destino.search).toBe(nuevo);
    await page.goto(viejo);
    expect(new URL(page.url()).pathname).toBe(destino.pathname);
    await expect(page.locator("h1")).toBeVisible();
  });
}

test("/alertas conserva la búsqueda al redirigir", async ({ page }) => {
  await page.goto("/alertas?q=cloro");
  await expect(page).toHaveURL(/\/oportunidades\/alerta\?q=cloro/);
  await expect(page.locator("h1")).toHaveText("Crea tu alerta");
});
