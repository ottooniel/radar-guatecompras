import type { Parecidas } from "@radar-guatecompras/core/estimacion";
import { LIMITE_COMPRA_DIRECTA_GTQ } from "@radar-guatecompras/core/modalidades";

/**
 * Escalas y medidas de las gráficas de Plot (GraficaPlot.tsx). Sin React ni
 * Plot: el servidor decide dominio, alto y si el límite se dibuja, para que
 * la lectura en palabras y la caja reservada (sin salto al cargar) coincidan
 * con lo que el navegador dibuja después.
 */

export const LIMITE = LIMITE_COMPRA_DIRECTA_GTQ;

/** Cuántas de las más recientes van rellenas (la tabla muestra las mismas). */
export const RECIENTES = 5;

export interface Dominio {
  desde: number;
  hasta: number;
  /** Límite de compra directa, solo si cae dentro de la escala. */
  limite: number | null;
}

export interface Mitad {
  mediana: number;
  p25: number;
  p75: number;
}

export type Spec =
  | {
      tipo: "puntos";
      formato: "monto" | "dias";
      /** La más reciente primero. */
      valores: number[];
      /** Cuántos de los primeros valores son de las 5 más recientes. */
      recientes: number;
      dominio: Dominio;
      /** `null` con menos de 5 compras: sin banda ni mediana. */
      mitad: Mitad | null;
      radio: number;
    }
  | {
      tipo: "barras";
      conteo: { ofertas: number; compras: number }[];
    }
  | {
      /** Bandeja e Inicio: banda, mediana y límite, sin puntos. */
      tipo: "regla";
      dominio: Dominio;
      mitad: Mitad;
      /** Con marcas de eje (Inicio); en la bandeja la escala va arriba. */
      eje: boolean;
    };

/** Márgenes del área de dibujo (px), compartidos con el alto reservado. */
export const MARGEN = {
  lado: 36,
  ejeAbajo: 24,
  etiqueta: 20,
  fila: 30,
};

/** Ancho de dibujo de referencia: el de 320 px menos márgenes y padding. */
const ANCHO_MINIMO = 320 - 32 - 2 * MARGEN.lado;
const ALTO_MAXIMO_PUNTOS = 120;

/**
 * Escala de una gráfica de puntos. Empieza en 0 si el mínimo es menos de un
 * tercio del máximo; si no, cerca del mínimo con margen. El límite entra si
 * cae dentro (pasado el primer 5 % de la escala) o hasta un 25 % más allá
 * del máximo (se estira la escala para que se vea); si no, queda fuera y la
 * lectura lo dice en palabras.
 */
export function dominioPuntos(
  valores: number[],
  limite: number | null,
): Dominio {
  const minimo = Math.min(...valores);
  const maximo = Math.max(...valores);
  if (maximo === minimo) {
    const desde = minimo < 3 ? 0 : minimo * 0.9;
    return conLimite(desde, maximo === 0 ? 1 : maximo * 1.1, maximo, limite);
  }
  const rango = maximo - minimo;
  const desde = minimo < maximo / 3 ? 0 : Math.max(0, minimo - rango * 0.08);
  return conLimite(desde, maximo + rango * 0.05, maximo, limite);
}

function conLimite(
  desde: number,
  hasta: number,
  maximo: number,
  limite: number | null,
): Dominio {
  // Pegado al borde izquierdo (menos del 5 % de la escala) no se lee: fuera.
  if (
    limite === null ||
    limite < desde + (hasta - desde) * 0.05 ||
    limite > maximo * 1.25
  ) {
    return { desde, hasta, limite: null };
  }
  return {
    desde,
    hasta: Math.max(hasta, limite + (limite - desde) * 0.04),
    limite,
  };
}

/**
 * Radio y alto del enjambre, sin depender del ancho: se cuenta cuántos puntos
 * caen en cada columna de 2 radios al ancho de 320 px (el peor caso). Si la
 * pila más alta no cabe en 120 px, los puntos se achican hasta 2 px.
 */
export function medidasPuntos(
  valores: number[],
  dominio: Dominio,
): { radio: number; alto: number } {
  const rango = dominio.hasta - dominio.desde || 1;
  let radio = 4.5;
  let pila = 0;
  for (; radio >= 2; radio -= 0.5) {
    const columnas = new Map<number, number>();
    for (const v of valores) {
      const c = Math.floor(
        (((v - dominio.desde) / rango) * ANCHO_MINIMO) / (2 * radio),
      );
      columnas.set(c, (columnas.get(c) ?? 0) + 1);
    }
    pila = Math.max(...columnas.values());
    if (pila * 2 * radio + 2 * radio + 8 <= ALTO_MAXIMO_PUNTOS) {
      break;
    }
  }
  radio = Math.max(radio, 2);
  const area = Math.min(
    ALTO_MAXIMO_PUNTOS,
    Math.max(28, pila * 2 * radio + 2 * radio + 8),
  );
  return { radio, alto: Math.ceil(area) };
}

/** Alto total de una gráfica de puntos: etiquetas arriba, eje abajo. */
export function altoPuntos(area: number, dominio: Dominio): number {
  return (
    area +
    MARGEN.ejeAbajo +
    MARGEN.etiqueta * (dominio.limite === null ? 1 : 2) +
    4
  );
}

export function altoBarras(filas: number): number {
  return filas * MARGEN.fila + 4;
}

export function altoRegla(eje: boolean): number {
  return 22 + (eje ? MARGEN.ejeAbajo : 0);
}

/** Q0, Q900, Q20k, Q1.5M: marcas de eje cortas. */
export function montoCorto(valor: number): string {
  const corto = (v: number, sufijo: string) =>
    `Q${Number(v.toFixed(v < 10 ? 1 : 0)).toLocaleString("en-US")}${sufijo}`;
  if (Math.abs(valor) < 1_000) {
    return `Q${Math.round(valor)}`;
  }
  if (Math.abs(valor) < 1_000_000) {
    return corto(valor / 1_000, "k");
  }
  return corto(valor / 1_000_000, "M");
}

/** «Mismo día», «1 día», «12 días». */
export function diasTexto(valor: number): string {
  const v = Number.isInteger(valor)
    ? valor.toLocaleString("en-US")
    : (Math.round(valor * 10) / 10).toLocaleString("en-US");
  return valor === 0 ? "Mismo día" : v === "1" ? "1 día" : `${v} días`;
}

/**
 * Marcas de eje «redondas» (pasos de 1, 2 o 5 × 10^k) dentro del dominio, a
 * lo sumo `cuantas`. En días, el paso es entero.
 */
export function marcas(
  dominio: Dominio,
  cuantas: number,
  enteras: boolean,
): number[] {
  const { desde, hasta } = dominio;
  const bruto = (hasta - desde) / Math.max(1, cuantas);
  const base = 10 ** Math.floor(Math.log10(bruto || 1));
  let paso =
    [1, 2, 5, 10].map((m) => m * base).find((p) => p >= bruto) ?? base * 10;
  if (enteras) {
    paso = Math.max(1, Math.round(paso));
  }
  const lista: number[] = [];
  for (let v = Math.ceil(desde / paso) * paso; v <= hasta + 1e-9; v += paso) {
    lista.push(Number(v.toPrecision(12)));
  }
  return lista;
}

const numero = (valor: string | null) =>
  valor === null ? null : Number(valor);

/** Mediana y percentiles de una fila de la bandeja, en números. */
export function mitadDe(parecidas: Parecidas): Mitad | null {
  const mediana = numero(parecidas.mediana);
  const p25 = numero(parecidas.p25);
  const p75 = numero(parecidas.p75);
  return mediana === null || p25 === null || p75 === null
    ? null
    : { mediana, p25, p75 };
}

/**
 * Escala de la regla de la bandeja: de Q0 al mayor percentil 75, con el
 * límite si la mitad no queda pegada al cero (p75 hasta 3 veces el límite).
 */
export function dominioRegla(mitades: Mitad[]): Dominio {
  const p75 = Math.max(...mitades.map((m) => m.p75), 1);
  const limite = p75 <= LIMITE * 3 ? LIMITE : null;
  const tope = limite === null ? p75 : Math.max(p75, limite);
  return { desde: 0, hasta: tope * 1.05, limite };
}

function mediana(valores: number[]): number {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 === 1
    ? orden[medio]!
    : (orden[medio - 1]! + orden[medio]!) / 2;
}

/**
 * Escala común de las filas de una página. Una fila cuya mediana pasa de 10
 * veces la mediana de las filas (o no llega a la décima parte, y quedaría
 * aplastada contra el cero) no cabe: usa la suya (`cabe` da false).
 */
export function escalaComun(lista: (Parecidas | null)[]): {
  dominio: Dominio | null;
  cabe: (parecidas: Parecidas) => boolean;
} {
  const mitades = lista.flatMap((p) => {
    const m = p === null ? null : mitadDe(p);
    return m === null ? [] : [m];
  });
  // Contra la mediana de todas (no de «las demás»): con filas muy
  // distintas, comparar cada una contra las demás las sacaba a todas.
  const base =
    mitades.length === 0 ? 0 : mediana(mitades.map((m) => m.mediana));
  const fuera = new Set(
    mitades
      .filter((m) => m.mediana > 10 * base || m.mediana * 10 < base)
      .map((m) => m.mediana),
  );
  const dentro = mitades.filter((m) => !fuera.has(m.mediana));
  return {
    dominio: dentro.length === 0 ? null : dominioRegla(dentro),
    cabe: (p) => {
      const m = mitadDe(p);
      return m !== null && !fuera.has(m.mediana);
    },
  };
}
