import {
  MINIMO_PARA_MEDIANA,
  type Parecidas,
} from "@radar-guatecompras/core/estimacion";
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

/** Escala acercada: los montos están muy juntos (`escalaCercana`). */
export interface Cerca {
  /** Entre marcas del eje; la escala empieza en un múltiplo. */
  paso: number;
  /** Compras que no se dibujan, a cada lado de la escala. */
  bajas: number;
  altas: number;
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
      /** La pila no cabe ni con puntos de 2 px: columnas en vez de puntos. */
      histograma: boolean;
      /** Solo si la escala se acercó. */
      cerca?: Cerca;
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
      /** Bandeja: la fila no usa la escala común (línea base punteada). */
      propia: boolean;
    };

/** Márgenes del área de dibujo (px), compartidos con el alto reservado. */
export const MARGEN = {
  lado: 36,
  ejeAbajo: 24,
  etiqueta: 20,
  fila: 30,
};

/**
 * Margen lateral: 36 px en el detalle (lugar para las etiquetas de arriba);
 * en las reglas chicas, 4 px en la bandeja y 12 en Inicio (las marcas).
 */
export function margenLado(spec: Spec): number {
  return spec.tipo !== "regla" ? MARGEN.lado : spec.eje ? 12 : 4;
}

/** Ancho de dibujo de referencia: el de 320 px menos márgenes y padding. */
const ANCHO_MINIMO = 320 - 32 - 2 * MARGEN.lado;
const ALTO_MAXIMO_PUNTOS = 80;
/** Más puntos que esto no se leen uno por uno: histograma. */
const MAXIMO_PUNTOS_ENJAMBRE = 80;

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
 * Corte de los extremos de una gráfica de puntos: p75 + 3 veces la mitad
 * (p75 − p25), y al menos el doble del p75 (y `minimo` más que el p75: los
 * días con la mitad en «Mismo día»). Lo que pasa del corte no se dibuja y la
 * lectura lo cuenta: un solo monto de Q40 millones dejaba la mediana pegada
 * al cero en 1 de cada 5 grupos reales (dic 2026).
 */
export function corteExtremos(mitad: Mitad, minimo = 0): number {
  return Math.max(
    mitad.p75 + 3 * (mitad.p75 - mitad.p25),
    2 * mitad.p75,
    mitad.p75 + minimo,
  );
}

/** 1, 2, 2.5 o 5 × 10ⁿ, desde `bruto` hacia arriba; siempre quetzales enteros. */
function pasoRedondo(bruto: number): number {
  const minimo = Math.max(1, bruto);
  const base = 10 ** Math.floor(Math.log10(minimo));
  return (
    [1, 2, 2.5, 5]
      .map((m) => m * base)
      .find((p) => p >= minimo && Number.isInteger(p)) ?? base * 10
  );
}

/**
 * Escala cercana de los montos: con la mitad en menos del 3 % de su monto
 * (de Q89,575 a Q89,768), una compra lejana dejaba todos los puntos en una
 * sola columna. La escala cubre 4 veces la mitad a cada lado, o menos si no
 * hay montos ahí, y lo que queda fuera se cuenta. El límite entra si cae
 * dentro o hasta un 5 % arriba del percentil 75. `null` si no toca acercarse
 * y sigue `dominioPuntos`. Recibe los montos sin los extremos.
 */
export function escalaCercana(
  valores: number[],
  { p25, p75 }: Mitad,
  limite: number,
): { dominio: Dominio; paso: number } | null {
  if (
    valores.length < MINIMO_PARA_MEDIANA ||
    valores.every((v) => v === valores[0]) ||
    p75 - p25 >= 0.03 * p75
  ) {
    return null;
  }
  const margen = Math.max(p75 - p25, 0.002 * p75);
  const arriba = limite >= p75 && limite <= 1.05 * p75 ? limite : p75;
  const tope = Math.max(p75 + 4 * margen, arriba);
  const fin = Math.max(arriba, ...valores.filter((v) => v <= tope));
  const inicio = p25 - 4 * margen;
  const paso = pasoRedondo((fin - inicio) / 5);
  const desde = Math.floor(inicio / paso) * paso;
  const hasta = Math.ceil(fin + paso / 2);
  return {
    dominio: {
      desde,
      hasta,
      limite: limite >= desde && limite <= hasta ? limite : null,
    },
    paso,
  };
}

/**
 * Radio y alto del enjambre, sin depender del ancho: se cuenta cuántos puntos
 * caen a menos de 2 radios entre sí al ancho de 320 px (el peor caso). Si la
 * pila más alta no cabe en 80 px, los puntos se achican hasta 2 px; si ni
 * así cabe, o hay más de 80 puntos, va un histograma (ningún punto queda
 * oculto). El alto deja 4 px libres arriba y abajo de la pila.
 */
export function medidasPuntos(
  valores: number[],
  dominio: Dominio,
): { radio: number; alto: number; histograma: boolean } {
  const rango = dominio.hasta - dominio.desde || 1;
  const x = valores
    .map((v) => ((v - dominio.desde) / rango) * ANCHO_MINIMO)
    .sort((a, b) => a - b);
  const area = (radio: number) => {
    let pila = 0;
    for (let i = 0, j = 0; j < x.length; j++) {
      while (x[j]! - x[i]! >= 2 * radio) i++;
      pila = Math.max(pila, j - i + 1);
    }
    return pila * 2 * radio + 2 * radio + 12;
  };
  if (valores.length > MAXIMO_PUNTOS_ENJAMBRE) {
    return { radio: 2, alto: ALTO_MAXIMO_PUNTOS, histograma: true };
  }
  for (let radio = 4.5; radio >= 2; radio -= 0.5) {
    const alto = area(radio);
    if (alto <= ALTO_MAXIMO_PUNTOS) {
      return { radio, alto: Math.ceil(Math.max(28, alto)), histograma: false };
    }
  }
  return { radio: 2, alto: ALTO_MAXIMO_PUNTOS, histograma: true };
}

export interface Columna {
  x1: number;
  x2: number;
  compras: number;
  minimo: number;
  maximo: number;
}

/**
 * Columnas del histograma: una por valor si hay pocos distintos (hasta 12);
 * si no, tramos iguales de la escala, de unos 14 px a `ancho`.
 */
export function columnas(
  valores: number[],
  dominio: Dominio,
  ancho: number,
): Columna[] {
  const rango = dominio.hasta - dominio.desde || 1;
  const distintos = [...new Set(valores)].sort((a, b) => a - b);
  if (distintos.length <= 12) {
    const medio = (rango * 6) / Math.max(1, ancho);
    return distintos.map((v) => ({
      x1: v - medio,
      x2: v + medio,
      compras: valores.filter((w) => w === v).length,
      minimo: v,
      maximo: v,
    }));
  }
  const tramos = Math.min(30, Math.max(8, Math.floor(ancho / 14)));
  const paso = rango / tramos;
  const lista = new Map<number, Columna>();
  for (const v of valores) {
    const i = Math.min(tramos - 1, Math.floor((v - dominio.desde) / paso));
    const c = lista.get(i);
    if (c === undefined) {
      const x1 = dominio.desde + i * paso;
      lista.set(i, { x1, x2: x1 + paso, compras: 1, minimo: v, maximo: v });
    } else {
      c.compras++;
      c.minimo = Math.min(c.minimo, v);
      c.maximo = Math.max(c.maximo, v);
    }
  }
  return [...lista.values()].sort((a, b) => a.x1 - b.x1);
}

/**
 * Renglones de etiquetas arriba de los puntos: la mediana, el límite si se
 * dibuja y las compras que quedan fuera de la escala cercana.
 */
export function filasEtiqueta(dominio: Dominio, cerca?: Cerca): number {
  return (
    1 +
    (dominio.limite === null ? 0 : 1) +
    (cerca !== undefined && cerca.bajas + cerca.altas > 0 ? 1 : 0)
  );
}

/** Alto total de una gráfica de puntos: etiquetas arriba, eje abajo. */
export function altoPuntos(
  area: number,
  dominio: Dominio,
  cerca?: Cerca,
): number {
  return (
    area + MARGEN.ejeAbajo + MARGEN.etiqueta * filasEtiqueta(dominio, cerca) + 4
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

/** Tope de una escala en palabras: «Q95k», «Q2.7 millones». */
export function topeTexto(valor: number): string {
  if (valor < 1_000_000) {
    return montoCorto(valor);
  }
  const m = Number((valor / 1_000_000).toFixed(1));
  return `Q${m.toLocaleString("en-US")} ${m === 1 ? "millón" : "millones"}`;
}

/** «63 %», «menos de 1 %». */
export function porcentaje(parte: number, total: number): string {
  const p = (parte / total) * 100;
  return p < 1 ? "menos de 1 %" : `${Math.round(p)} %`;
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

/**
 * Marcas redondas para el detalle: una cada ~90 px y al menos 3 si el
 * dominio lo permite (Q0, Q20k, Q40k… en vez de extremos como «Q93k»).
 */
export function marcasRedondas(
  dominio: Dominio,
  dentro: number,
  enteras: boolean,
): number[] {
  let cuantas = Math.max(2, Math.floor(dentro / 90));
  let lista = marcas(dominio, cuantas, enteras);
  for (let i = 0; i < 6 && lista.length < 3; i++) {
    cuantas += 1;
    lista = marcas(dominio, cuantas, enteras);
  }
  return lista;
}

/**
 * Marcas de la escala cercana: una por paso desde el inicio, o una cada 2, 4…
 * si no caben `cuantas`.
 */
export function marcasCercanas(
  { desde, hasta }: Dominio,
  paso: number,
  cuantas: number,
): number[] {
  let salto = paso;
  while ((hasta - desde) / salto > Math.max(1, cuantas)) {
    salto *= 2;
  }
  return Array.from(
    { length: Math.floor((hasta - desde) / salto) + 1 },
    (_, i) => desde + i * salto,
  );
}

/**
 * Marca de la escala cercana, siempre exacta: «Q89,250» con pasos de menos de
 * Q1,000; si no, «Q482.5k» o «Q1.95M». Con `montoCorto` varias se repetían.
 */
export function marcaCercana(valor: number, paso: number): string {
  const q = (v: number) =>
    `Q${v.toLocaleString("en-US", { maximumFractionDigits: 4 })}`;
  if (paso < 1_000) {
    return q(valor);
  }
  return valor < 1_000_000
    ? `${q(valor / 1_000)}k`
    : `${q(valor / 1_000_000)}M`;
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
 * Escala común de las filas de una página. Solo cuentan las filas que dibujan
 * la regla (MINIMO_PARA_MEDIANA o más compras). La escala sale de las filas
 * cuya mediana no pasa de 10 veces la mediana de las filas ni queda debajo de
 * su décima parte. Otra fila también cabe si su mitad entra en esa escala sin
 * quedar aplastada (p75 de al menos la décima parte del tope); si no, usa la
 * suya (`cabe` da false).
 */
export function escalaComun(lista: (Parecidas | null)[]): {
  dominio: Dominio | null;
  cabe: (parecidas: Parecidas) => boolean;
} {
  const mitadDibujada = (p: Parecidas | null) =>
    p === null || p.n < MINIMO_PARA_MEDIANA ? null : mitadDe(p);
  const mitades = lista.flatMap((p) => {
    const m = mitadDibujada(p);
    return m === null ? [] : [m];
  });
  // Contra la mediana de todas (no de «las demás»): con filas muy
  // distintas, comparar cada una contra las demás las sacaba a todas.
  const base =
    mitades.length === 0 ? 0 : mediana(mitades.map((m) => m.mediana));
  const lejos = (m: Mitad) => m.mediana > 10 * base || m.mediana * 10 < base;
  const dentro = mitades.filter((m) => !lejos(m));
  const dominio = dentro.length === 0 ? null : dominioRegla(dentro);
  return {
    dominio,
    cabe: (p) => {
      const m = mitadDibujada(p);
      if (m === null || dominio === null) {
        return false;
      }
      return (
        !lejos(m) || (m.p75 <= dominio.hasta && m.p75 >= dominio.hasta / 10)
      );
    },
  };
}
