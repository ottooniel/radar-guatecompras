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
 * mitad, entre 5 y 8 · estimado con 31 compras». `corto` quita «la mitad»
 * (bandeja en celular).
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
      return {
        valor: "Sin datos suficientes para una mediana",
        detalle: `${rango} en ${compras}`,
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
