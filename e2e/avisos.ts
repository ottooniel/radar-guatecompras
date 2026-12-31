import { expect, type Page } from "@playwright/test";

declare global {
  interface Window {
    oido: string[];
  }
}

/**
 * Apunta, desde aquí, lo que recibe un lector de pantalla: el texto de cada
 * región viva que cambia y lo que diga el anunciador de Next. Se marca lo que
 * un lector puede perder: `nace` si la región aparece ya con el texto, `ocupada`
 * si cambia dentro de una zona con aria-busy y `junto` si había cambiado menos
 * de 150 ms antes, que Chrome manda como un solo cambio. El «Cargando…» de los
 * esqueletos no se apunta: sale o no según lo que tarde la página.
 */
export async function escuchar(page: Page): Promise<void> {
  // Next lo pone después de hidratar.
  await page.locator("next-route-announcer").waitFor({ state: "attached" });
  await page.evaluate(() => {
    window.oido = [];
    const limpio = (nodo: Node) =>
      (nodo.textContent ?? "").replace(/\s+/g, " ").trim();
    const antes = new Map<Element, { texto: string; desde: number }>();
    const revisar = () => {
      for (const region of Array.from(
        document.querySelectorAll("[role=status], [role=alert]"),
      )) {
        const texto = limpio(region);
        const previo = antes.get(region);
        if (texto === previo?.texto) {
          continue;
        }
        const ahora = performance.now();
        antes.set(region, { texto, desde: ahora });
        if (texto !== "" && texto !== "Cargando…") {
          window.oido.push(
            previo === undefined
              ? `nace: ${texto}`
              : region.closest("[aria-busy=true]") !== null
                ? `ocupada: ${texto}`
                : ahora - previo.desde < 150
                  ? `junto: ${texto}`
                  : texto,
          );
        }
      }
    };
    revisar();
    const todo = { childList: true, subtree: true, characterData: true };
    new MutationObserver(revisar).observe(document, todo);
    const next = document.querySelector("next-route-announcer")!.shadowRoot!;
    new MutationObserver(() => {
      if (limpio(next) !== "") {
        window.oido.push(`Next: ${limpio(next)}`);
      }
    }).observe(next, todo);
  });
}

/** Hace `accion` y exige que se oigan `textos`, cada uno una vez, y nada más. */
export async function seOye(
  page: Page,
  accion: () => Promise<unknown>,
  ...textos: string[]
): Promise<void> {
  await page.evaluate(() => {
    window.oido = [];
  });
  await accion();
  const oido = () => page.evaluate(() => window.oido);
  await expect.poll(oido).toEqual(textos);
  // Un segundo aviso llegaría después.
  await page.waitForTimeout(500);
  expect(await oido()).toEqual(textos);
}
