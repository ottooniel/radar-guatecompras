import { formatoMontoRedondeado } from "./formato";

/**
 * Regla única de estimaciones del diseño v4.1: con 5 casos o más se da la
 * mediana y «la mitad, entre X y Y» (percentiles 25 y 75); con menos, «sin
 * datos suficientes para una mediana» y los valores observados.
 */
export const MINIMO_PARA_MEDIANA = 5;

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
  return n === 1 ? "1 día" : `${n} días`;
}

/**
 * Texto del plazo habitual, como en la bandeja: «6 días (mediana)» y «la
 * mitad, entre 5 y 8 · estimado con 31 compras». Con menos de 5, primero lo
 * observado («13 días en 2 compras») y de detalle «pocas para una mediana».
 * `corto` quita «la mitad» (bandeja en celular).
 */
export function textoPlazo(
  estimacion: Estimacion,
  opciones: { corto?: boolean } = {},
): { valor: string; detalle: string } {
  switch (estimacion.tipo) {
    case "sin_datos":
      return { valor: "Sin datos", detalle: "" };
    case "insuficiente": {
      const rango =
        estimacion.minimo === estimacion.maximo
          ? dias(estimacion.minimo)
          : `de ${estimacion.minimo} a ${dias(estimacion.maximo)}`;
      const compras =
        estimacion.n === 1 ? "1 compra" : `${estimacion.n} compras`;
      // Primero lo observado; que no alcanza para una mediana va de detalle.
      return {
        valor: `${rango.charAt(0).toLocaleUpperCase("es")}${rango.slice(1)} en ${compras}`,
        detalle: "pocas para una mediana",
      };
    }
    case "mediana": {
      const mitad = opciones.corto === true ? "entre" : "la mitad, entre";
      return {
        valor: `${dias(estimacion.mediana)} (mediana)`,
        detalle: `${mitad} ${estimacion.desde} y ${estimacion.hasta} · estimado con ${estimacion.n} compras`,
      };
    }
    default: {
      const agotado: never = estimacion;
      throw new Error(`Estimación no contemplada: ${String(agotado)}`);
    }
  }
}

/** Compras parecidas: cuántas y sus montos adjudicados en quetzales. */
export interface Parecidas {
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
  const valor = `${parecidas.n}${periodo}`;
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
