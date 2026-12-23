import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

/** Retrasa 3 s cada pedido de navegación del cliente (RSC). */
export async function redLenta(page: Page): Promise<void> {
  await page.route("**/*", async (ruta) => {
    if (ruta.request().headers()["rsc"] === "1") {
      await new Promise((listo) => setTimeout(listo, 3000));
    }
    await ruta.continue().catch(() => undefined);
  });
}

/**
 * Milisegundos entre el clic y aria-busy en la zona, medidos en la página
 * (sin la latencia de Playwright).
 */
export async function msHastaOcupada(
  page: Page,
  objetivo: Locator,
  zona: string,
): Promise<number> {
  await page.evaluate((id) => {
    const w = window as unknown as { clic?: number; ocupada?: number };
    document.addEventListener(
      "click",
      () => {
        w.clic = performance.now();
      },
      { capture: true, once: true },
    );
    new MutationObserver((_, obs) => {
      if (document.getElementById(id)?.getAttribute("aria-busy") === "true") {
        w.ocupada = performance.now();
        obs.disconnect();
      }
    }).observe(document.body, {
      attributes: true,
      subtree: true,
      attributeFilter: ["aria-busy"],
    });
  }, zona);
  await objetivo.click();
  await expect(page.locator(`#${zona}`)).toHaveAttribute("aria-busy", "true");
  return page.evaluate(() => {
    const w = window as unknown as { clic: number; ocupada: number };
    return w.ocupada - w.clic;
  });
}

/**
 * La primera parte del HTML transmitido: el marco y el esqueleto de
 * loading.tsx, antes de que llegue el contenido de la página.
 */
async function soloEsqueleto(page: Page, ruta: string): Promise<void> {
  await page.route(
    (url) => url.pathname === ruta.split("?")[0],
    async (r) => {
      if (r.request().resourceType() !== "document") {
        return r.continue();
      }
      const respuesta = await r.fetch();
      const html = await respuesta.text();
      const corte = html.indexOf('<div hidden id="S:');
      await r.fulfill({
        response: respuesta,
        body: corte === -1 ? html : `${html.slice(0, corte)}</body></html>`,
      });
    },
  );
  await page.goto(ruta);
}

export function probarCarga(nombre: string, ruta: string) {
  test(`carga de ${nombre}: esqueleto ocupado, «Cargando…» y axe`, async ({
    page,
  }, info) => {
    await soloEsqueleto(page, ruta);
    const carga = page.locator(".sk-carga");
    await expect(carga).toHaveAttribute("aria-busy", "true");
    await expect(carga.getByRole("status")).toHaveText("Cargando…");
    await expect(carga.locator(".sk").first()).toBeVisible();
    // El único h1 es el de la página, cuando llega.
    await expect(page.locator("h1")).toHaveCount(0);
    const { violations } = await new AxeBuilder({ page })
      .include(".sk-carga")
      .analyze();
    expect(violations).toEqual([]);
    await page.screenshot({
      path: `e2e/resultados/capturas/carga-${nombre}-${info.project.name}.png`,
      fullPage: true,
      style: "nextjs-portal { display: none }",
    });
  });
}
