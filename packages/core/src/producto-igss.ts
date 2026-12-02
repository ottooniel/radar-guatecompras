/**
 * Código de producto y número de solicitud que el IGSS pone en el título:
 * «CÓDIGO IGSS 10,403 CANAGLIFLOZINA … SOLICITUD: 4394/2026.». El OCDS no los
 * trae en otro campo. Solo cuenta «Código IGSS»: «CODIGO 637» a secas puede ser
 * de otra lista (procedimientos, SIAF).
 */

// Miles con coma primero: «10,403» y no «10». «16158, P. 9265» no tiene
// miles: queda 16158. Postgres prefiere la coincidencia más larga y JS la
// primera alternativa; con este orden dan lo mismo.
const CODIGO = String.raw`codigo\s+igss\s*:?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)`;
const EXPRESION_CODIGO = new RegExp(CODIGO, "i");

const SOLICITUD =
  /\b(solicitud|pedido)\b(?:\s+no\.?)?\s*:?\s*([0-9]+[/-][0-9]{4})/i;

function sinTildes(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "");
}

/** «CÓDIGO IGSS 10,403 …» → "10403". Sin código, null. */
export function codigoIgss(titulo: string | null | undefined): string | null {
  const encontrado = EXPRESION_CODIGO.exec(sinTildes(titulo ?? ""));
  return encontrado?.[1]?.replaceAll(",", "") ?? null;
}

/**
 * Lo mismo que `codigoIgss`, en Postgres, sobre la columna `columna` (texto
 * SQL de confianza, nunca de la persona). Necesita la extensión unaccent.
 */
export function codigoIgssSql(columna: string): string {
  return `replace(substring(unaccent(${columna}) FROM '(?i)${CODIGO}'), ',', '')`;
}

export interface SolicitudIgss {
  /** Como viene en el título: «Solicitud» o «Pedido». */
  palabra: "Solicitud" | "Pedido";
  /** "4394/2026" */
  numero: string;
}

/** «SOLICITUD: 4394/2026» o «Pedido No. 1680/2026». */
export function solicitudIgss(
  titulo: string | null | undefined,
): SolicitudIgss | null {
  const encontrado = SOLICITUD.exec(sinTildes(titulo ?? ""));
  if (encontrado?.[1] === undefined || encontrado[2] === undefined) {
    return null;
  }
  return {
    palabra: encontrado[1].toLowerCase() === "pedido" ? "Pedido" : "Solicitud",
    numero: encontrado[2],
  };
}
