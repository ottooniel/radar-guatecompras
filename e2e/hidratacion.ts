import type { Page } from "@playwright/test";

/**
 * Espera a que React haya hidratado el elemento: antes, Escape, clic fuera o
 * el foco que maneja React no responden. Con la máquina cargada la hidratación
 * llega después de `load`, y las pruebas fallaban a veces.
 */
export async function esperarHidratacion(
  page: Page,
  selector = "main",
): Promise<void> {
  await page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    return (
      el !== null &&
      Object.keys(el).some((clave) => clave.startsWith("__reactFiber"))
    );
  }, selector);
}
