import { leerAnalisis } from "@radar-guatecompras/core/analisis";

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
 * pasa a Análisis. La búsqueda pasa a Explorar con lo que tiene equivalente:
 * q, departamento y modalidad tal cual, y desde/hasta (AAAA-MM-DD) como mes.
 * Estado, categoría (bienes/servicios/obras), adjudicación y página no tienen
 * equivalente y se descartan; también un valor que Explorar rechazaría.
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
  const destino = new URLSearchParams();
  const intentar = (clave: string, valor: string | null | undefined) => {
    if (valor === null || valor === undefined || valor.trim() === "") {
      return;
    }
    destino.set(clave, valor.trim());
    if (!leerAnalisis(destino).ok) {
      destino.delete(clave);
    }
  };
  intentar("q", search.get("q"));
  intentar("departamento", search.get("departamento"));
  intentar("modalidad", search.get("modalidad"));
  for (const clave of ["desde", "hasta"]) {
    intentar(clave, /^(\d{4}-\d{2})-\d{2}$/.exec(search.get(clave) ?? "")?.[1]);
  }
  const consulta = destino.toString();
  return consulta === "" ? "/analisis" : `/analisis?${consulta}`;
}
