import { leerAnalisis } from "@radar-guatecompras/core/analisis";
import { leerBandeja } from "@radar-guatecompras/core/parametros";

/** Parámetros de la búsqueda v3 que vivía en `/`. */
const PARAMETROS_V3 = [
  "q",
  "departamento",
  "estado",
  "modalidad",
  "categoria",
  "desde",
  "hasta",
  "adjudicacion",
  "pagina",
] as const;

/**
 * Destino de un enlace de la interfaz v3, o `null` si no es uno. La ficha
 * pasa a Análisis. Con estado=Vigente, la búsqueda pasa a la bandeja de
 * compras abiertas con q y departamento. Cualquier otra pasa a Explorar con lo
 * que tiene equivalente: q, departamento y modalidad tal cual, y desde/hasta
 * (AAAA-MM-DD) como mes, en orden si venían al revés. Estado, categoría
 * (bienes/servicios/obras), adjudicación y página no tienen equivalente y se
 * descartan; también un valor que el destino rechazaría.
 */
export function redireccionV3(
  ruta: string,
  search: URLSearchParams,
): string | null {
  const proceso = /^\/proceso\/([^/]+)\/?$/.exec(ruta);
  if (proceso !== null) {
    return `/analisis/proceso/${proceso[1]}`;
  }
  if (ruta !== "/" || !PARAMETROS_V3.some((clave) => search.has(clave))) {
    return null;
  }
  const vigente = search.get("estado")?.trim().toLowerCase() === "vigente";
  const base = vigente ? "/oportunidades" : "/analisis";
  const valido = vigente
    ? (s: URLSearchParams) => leerBandeja(s).ok
    : (s: URLSearchParams) => leerAnalisis(s).ok;
  const destino = new URLSearchParams();
  const intentar = (clave: string, valor: string | null | undefined) => {
    if (valor === null || valor === undefined || valor.trim() === "") {
      return;
    }
    destino.set(clave, valor.trim());
    if (!valido(destino)) {
      destino.delete(clave);
    }
  };
  intentar("q", search.get("q"));
  intentar("departamento", search.get("departamento"));
  if (!vigente) {
    intentar("modalidad", search.get("modalidad"));
    const mes = (clave: string) =>
      /^(\d{4}-\d{2})-\d{2}$/.exec(search.get(clave) ?? "")?.[1];
    let [desde, hasta] = [mes("desde"), mes("hasta")];
    if (desde !== undefined && hasta !== undefined && desde > hasta) {
      [desde, hasta] = [hasta, desde];
    }
    intentar("desde", desde);
    intentar("hasta", hasta);
  }
  const consulta = destino.toString();
  return consulta === "" ? base : `${base}?${consulta}`;
}
