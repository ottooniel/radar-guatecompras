import {
  MINIMO_PARA_MEDIANA,
  type Parecidas,
  type Plazo,
} from "@radar-guatecompras/core/estimacion";
import type { Cifra } from "@radar-guatecompras/core/oportunidades";
import { aProveedor, aTitulo } from "@radar-guatecompras/core/titulo";
import { urlCanonica } from "./env";

/** La API entrega una página; la web acumula. 20 en procesos y en grupos. */
export const POR_PAGINA_API = 20;

export const NOTA_ANALISIS =
  "Adjudicado no es pagado. Radar no lee los PDF de Guatecompras. Los indicadores describen datos publicados; no son una acusación.";

/** Mediana y percentiles solo con 5 casos o más, como la bandeja. */
export function plazoAJson(plazo: Plazo | null): {
  n: number;
  mediana: number | null;
  p25: number | null;
  p75: number | null;
  minimo: number;
  maximo: number;
} | null {
  if (plazo === null) {
    return null;
  }
  const conMediana = plazo.n >= MINIMO_PARA_MEDIANA;
  return {
    n: plazo.n,
    mediana: conMediana ? plazo.mediana : null,
    p25: conMediana ? plazo.p25 : null,
    p75: conMediana ? plazo.p75 : null,
    minimo: plazo.minimo,
    maximo: plazo.maximo,
  };
}

/** Las cifras de «compras parecidas aquí» en la bandeja, con n. */
export function parecidasAJson(parecidas: Parecidas | null): {
  n: number;
  mediana: string | null;
  p25: string | null;
  p75: string | null;
  minimo: string | null;
  maximo: string | null;
} | null {
  if (parecidas === null) {
    return null;
  }
  const conMediana = parecidas.n >= MINIMO_PARA_MEDIANA;
  return {
    n: parecidas.n,
    mediana: conMediana ? parecidas.mediana : null,
    p25: conMediana ? parecidas.p25 : null,
    p75: conMediana ? parecidas.p75 : null,
    minimo: parecidas.minimo,
    maximo: parecidas.maximo,
  };
}

/** Una cifra del detalle. Con menos de 5, observados y sin mediana. */
export function cifraAJson<T>(cifra: Cifra<T>): {
  n: number;
  mediana: T | null;
  p25: T | null;
  p75: T | null;
  minimo: T | null;
  maximo: T | null;
  observados: T[];
} {
  const conMediana = cifra.n >= MINIMO_PARA_MEDIANA;
  return {
    n: cifra.n,
    mediana: conMediana ? cifra.mediana : null,
    p25: conMediana ? cifra.p25 : null,
    p75: conMediana ? cifra.p75 : null,
    minimo: cifra.minimo,
    maximo: cifra.maximo,
    observados: cifra.observados,
  };
}

/** Título como lo muestra la bandeja. Vacío queda en null. */
export function tituloPublico(texto: string | null | undefined): string | null {
  const listo = aTitulo(texto);
  return listo === "" ? null : listo;
}

/** Nombre de proveedor como lo muestra Análisis. */
export function proveedorPublico(
  texto: string | null | undefined,
): string | null {
  const listo = aProveedor(texto);
  return listo === "" ? null : listo;
}

/**
 * URL absoluta en el sitio. En producción usa SITIO_URL; fuera, SITIO_URL si
 * existe y si no el origen de la petición.
 */
export function urlRadar(peticion: string, ruta: string): string {
  const url = urlCanonica(ruta, peticion);
  if (url === null) {
    throw new Error("No se pudo armar la URL de Radar");
  }
  return url;
}
