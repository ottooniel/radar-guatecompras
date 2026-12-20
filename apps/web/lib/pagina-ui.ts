/** Tamaños de página de la interfaz. Las APIs siguen en 20. */
export const TAMANOS_UI = [10, 20, 50] as const;
export type TamanoUi = (typeof TAMANOS_UI)[number];
export const TAMANO_UI_OMISION: TamanoUi = 10;

export function leerTamanoUi(valor: string | null | undefined): TamanoUi {
  const n = Number(valor);
  return TAMANOS_UI.includes(n as TamanoUi)
    ? (n as TamanoUi)
    : TAMANO_UI_OMISION;
}

export function paginasDe(total: number, tamano: number): number {
  return Math.max(1, Math.ceil(total / tamano));
}

export function tamanosDe(
  hrefTamano: (tamano: TamanoUi) => string,
): { valor: string; href: string }[] {
  return TAMANOS_UI.map((n) => ({ valor: String(n), href: hrefTamano(n) }));
}
