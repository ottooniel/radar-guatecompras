import { formatoEntero, formatoMontoRedondeado } from "./formato";

/**
 * Regla de estimaciones (v4.2): con 5 casos o más se da la mediana y el
 * rango entre los percentiles 25 y 75; con menos, «sin datos suficientes».
 */
export const MINIMO_PARA_MEDIANA = 5;

/** «Suele recibir pocas ofertas»: compras terminadas que hacen falta… */
export const MINIMO_TERMINADAS = 10;
/** …y qué porcentaje de ellas tuvo una oferta o ninguna. */
export const PORCENTAJE_POCAS_OFERTAS = 80;

/** Compras terminadas con la misma descripción y modalidad, de todo el país. */
export interface PocasOfertas {
  terminadas: number;
  conUnaONinguna: number;
}

/** El conteo si llega a los dos umbrales; si no, `null`: no se muestra nada. */
export function siPocasOfertas(conteo: PocasOfertas): PocasOfertas | null {
  return conteo.terminadas >= MINIMO_TERMINADAS &&
    conteo.conUnaONinguna * 100 >= conteo.terminadas * PORCENTAJE_POCAS_OFERTAS
    ? conteo
    : null;
}

export interface Plazo {
  n: number;
  mediana: number;
  p25: number;
  p75: number;
  minimo: number;
  maximo: number;
}

export type Estimacion =
  | {
      tipo: "mediana";
      n: number;
      mediana: number;
      desde: number;
      hasta: number;
    }
  | { tipo: "insuficiente"; n: number; minimo: number; maximo: number }
  | { tipo: "sin_datos" };

export function estimarPlazo(plazo: Plazo | null | undefined): Estimacion {
  if (plazo === null || plazo === undefined || plazo.n <= 0) {
    return { tipo: "sin_datos" };
  }
  if (plazo.n < MINIMO_PARA_MEDIANA) {
    return {
      tipo: "insuficiente",
      n: plazo.n,
      minimo: plazo.minimo,
      maximo: plazo.maximo,
    };
  }
  return {
    tipo: "mediana",
    n: plazo.n,
    mediana: Math.round(plazo.mediana),
    desde: Math.round(plazo.p25),
    hasta: Math.round(plazo.p75),
  };
}

function dias(n: number): string {
  return n === 1 ? "1 día" : `${formatoEntero(n)} días`;
}

/**
 * Texto del plazo habitual: «6 días» y «entre 5 y 8 días». El rango sale de
 * los percentiles 25 y 75 del cálculo. Con menos de 5 casos no se da cifra.
 */
export function textoPlazo(estimacion: Estimacion): {
  valor: string;
  detalle: string;
} {
  switch (estimacion.tipo) {
    case "sin_datos":
      return { valor: "Sin datos", detalle: "" };
    case "insuficiente":
      return {
        valor: "Sin datos suficientes",
        detalle: "pocas compras anteriores",
      };
    case "mediana":
      return {
        valor: dias(estimacion.mediana),
        detalle:
          estimacion.desde === estimacion.hasta
            ? `por lo general, ${dias(estimacion.desde)}`
            : `entre ${formatoEntero(estimacion.desde)} y ${dias(estimacion.hasta)}`,
      };
    default: {
      const agotado: never = estimacion;
      throw new Error(`Estimación no contemplada: ${String(agotado)}`);
    }
  }
}

/**
 * Con qué se comparó: el mismo producto en todo el país o, si no hay
 * suficientes, la misma unidad y el mismo rubro.
 */
export type BaseParecidas = "producto" | "unidad_rubro";

/** Compras parecidas: cuántas y sus montos adjudicados en quetzales. */
export interface Parecidas {
  base: BaseParecidas;
  n: number;
  mediana: string | null;
  p25: string | null;
  p75: string | null;
  minimo: string | null;
  maximo: string | null;
}

/**
 * Texto de «Compras parecidas aquí»: «4 en 5 meses» y «de Q5,900 a Q18,400».
 * `corto` quita «en 5 meses» (bandeja en celular). `meses` = meses cargados.
 */
export function textoParecidas(
  parecidas: Parecidas | null,
  opciones: { meses: number; corto?: boolean },
): { valor: string; detalle: string } {
  const { meses } = opciones;
  const corto = opciones.corto === true;
  if (parecidas === null) {
    return { valor: "Sin datos suficientes", detalle: "" };
  }
  const periodo =
    corto || meses === 0
      ? ""
      : meses === 1
        ? " en 1 mes"
        : ` en ${meses} meses`;
  if (parecidas.n === 0) {
    return { valor: `${corto ? "ninguna" : "Ninguna"}${periodo}`, detalle: "" };
  }
  const valor = `${formatoEntero(parecidas.n)}${periodo}`;
  if (parecidas.n >= MINIMO_PARA_MEDIANA) {
    return {
      valor,
      detalle: `mediana ${quetzales(parecidas.mediana)} · la mitad, entre ${quetzales(parecidas.p25)} y ${quetzales(parecidas.p75)}`,
    };
  }
  return {
    valor,
    detalle:
      parecidas.n === 1
        ? `por ${quetzales(parecidas.minimo)}`
        : `de ${quetzales(parecidas.minimo)} a ${quetzales(parecidas.maximo)}`,
  };
}

function quetzales(valor: string | null): string {
  return formatoMontoRedondeado(valor) ?? "monto no publicado";
}
