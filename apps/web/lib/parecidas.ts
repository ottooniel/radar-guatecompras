import { MINIMO_PARA_MEDIANA } from "@radar-guatecompras/core/estimacion";
import { formatoMontoRedondeado } from "@radar-guatecompras/core/formato";
import type {
  Cifra as CifraParecidas,
  ResumenParecidas,
} from "@radar-guatecompras/core/oportunidades";
import {
  altoBarras,
  altoPuntos,
  corteExtremos,
  dominioPuntos,
  escalaCercana,
  LIMITE,
  medidasPuntos,
  RECIENTES,
  type Cerca,
  type Spec,
} from "@/lib/graficas";

export const LISTA = new Intl.ListFormat("es", { type: "conjunction" });

export const quetzales = (valor: string) =>
  formatoMontoRedondeado(valor) ?? "monto no publicado";
export const entero = (valor: number) =>
  Math.round(valor).toLocaleString("en-US");

/** «en los últimos 5 meses», según los meses cargados. */
export function enPeriodo(meses: number): string {
  return meses === 0
    ? "en los datos cargados"
    : meses === 1
      ? "en el último mes"
      : `en los últimos ${meses} meses`;
}

/** Lo que pinta el servidor de una cifra con gráfica. */
export interface ConGrafica {
  spec: Spec;
  alto: number;
  lectura: string;
  descripcion: string;
}

export interface Medida {
  etiqueta: string;
  cifra: CifraParecidas<number>;
  /** El valor con su unidad: «1 oferta», «Q72,000», «Mismo día». */
  valor: (v: number) => string;
  /** Un número suelto: «6», «Q94,500». */
  numero: (v: number) => string;
  /** «ofertas», «días»; sin unidad (montos), el número ya la trae. */
  unidad?: string;
  /** De las parecidas más recientes (hasta 150); null sin el dato. */
  valores: (number | null)[];
  /** Todas las parecidas, con o sin el dato. */
  total: number;
}

function mitadDe(cifra: CifraParecidas<number>) {
  return cifra.n >= MINIMO_PARA_MEDIANA &&
    cifra.mediana !== null &&
    cifra.p25 !== null &&
    cifra.p75 !== null
    ? { mediana: cifra.mediana, p25: cifra.p25, p75: cifra.p75 }
    : null;
}

/** «La mitad: Q72,000 a Q86,843», «Todas: 1 oferta». */
function textoMitad(medida: Medida): string {
  const { cifra, numero, valor, unidad } = medida;
  const con = (v: number) =>
    unidad === undefined ? numero(v) : `${numero(v)} ${unidad}`;
  if (
    cifra.minimo !== null &&
    cifra.maximo !== null &&
    numero(cifra.minimo) === numero(cifra.maximo)
  ) {
    return `Todas: ${valor(cifra.minimo)}`;
  }
  const p25 = cifra.p25 ?? 0;
  const p75 = cifra.p75 ?? 0;
  if (numero(p25) === numero(p75)) {
    return `La mitad: ${valor(p25)}`;
  }
  const desde = unidad === "días" && p25 === 0 ? "del mismo día" : numero(p25);
  return `La mitad: ${desde} a ${con(p75)}`;
}

/** «de Q19,250 a Q89,957», «del mismo día a 40 días». */
function textoExtremos(medida: Medida): string {
  const { cifra, valor } = medida;
  const minimo = valor(cifra.minimo ?? 0);
  const desde = minimo === "Mismo día" ? "del mismo día" : `de ${minimo}`;
  return `${desde} a ${valor(cifra.maximo ?? 0)}`;
}

const minuscula = (texto: string) =>
  texto.charAt(0).toLocaleLowerCase("es") + texto.slice(1);

/** Monto y días: un punto por compra, la banda de la mitad y la mediana. */
export function puntos(
  medida: Medida,
  formato: "monto" | "dias",
): ConGrafica | null {
  const mitad = mitadDe(medida.cifra);
  if (mitad === null) {
    return null;
  }
  // Los extremos (más allá del corte) no se dibujan: la lectura los cuenta.
  const crudo = corteExtremos(mitad, formato === "dias" ? 10 : 0);
  const corte = formato === "dias" ? Math.ceil(crudo) : Math.round(crudo);
  const conDato = medida.valores.filter((v): v is number => v !== null);
  const cercana =
    formato === "monto"
      ? escalaCercana(
          conDato.filter((v) => v <= corte),
          mitad,
          LIMITE,
        )
      : null;
  // Con la escala cercana solo se dibuja lo que cabe en ella.
  const desde = cercana?.dominio.desde ?? -Infinity;
  const hasta = cercana?.dominio.hasta ?? corte;
  const seDibuja = (v: number) => v >= desde && v <= hasta;
  const valores = conDato.filter(seDibuja);
  const bajas = conDato.filter((v) => v < desde).length;
  const altas = conDato.length - valores.length - bajas;
  const cerca: Cerca | undefined = cercana
    ? { paso: cercana.paso, bajas, altas }
    : undefined;
  const recientes = medida.valores
    .slice(0, RECIENTES)
    .filter((v) => v !== null && seDibuja(v)).length;
  const limite = formato === "monto" ? LIMITE : null;
  const dominio =
    cercana?.dominio ??
    dominioPuntos([...valores, mitad.p25, mitad.p75, mitad.mediana], limite);
  const { radio, alto, histograma } = medidasPuntos(valores, dominio);
  const { cifra, valor, etiqueta } = medida;
  const q = quetzales(String(LIMITE));
  const textoLimite =
    limite === null
      ? ""
      : dominio.limite !== null
        ? ` Punteada: límite de compra directa, ${q}.`
        : limite > dominio.desde && limite < dominio.hasta
          ? ` El límite de compra directa (${q}) queda pegado al inicio de la escala: no se dibuja.`
          : ` El límite de compra directa (${q}) queda fuera de la escala: no se dibuja.`;
  // valores trae hasta 150 de las más recientes; se cuentan las que tienen
  // el dato, contra todas las que lo tienen (cifra.n).
  const parcial = conDato.length < cifra.n;
  const compras = (n: number) =>
    n === 1 ? "1 compra" : `${entero(n)} compras`;
  const comprasAltas = `${compras(altas)} de más de ${valor(hasta)}`;
  // Con la escala cercana, el conteo dice sobre cuántas compras es.
  const sobre =
    cerca !== undefined && parcial
      ? `las ${entero(conDato.length)} más recientes`
      : "";
  const textoFuera =
    altas === 0
      ? ""
      : ` Fuera de la escala${sobre && `, de ${sobre}`}: ${comprasAltas}.`;
  const textoBajas =
    bajas === 0
      ? ""
      : ` ${sobre && `De ${sobre}, `}${compras(bajas)} ${bajas === 1 ? "queda" : "quedan"} por debajo de ${valor(desde)}, fuera de la escala.`;
  const textoCerca =
    cerca === undefined
      ? ""
      : ` La escala empieza en ${valor(desde)} porque los montos están muy juntos.${textoBajas}`;
  const fuera = [
    ...(bajas === 0 ? [] : [`${compras(bajas)} por debajo de ${valor(desde)}`]),
    ...(altas === 0 ? [] : [comprasAltas]),
  ];
  const tope = parcial
    ? ` ${histograma ? "Columnas" : "Puntos"}: las ${entero(conDato.length)} más recientes de ${entero(cifra.n)}. La mediana y la mitad usan todas.`
    : "";
  const mitadTexto = textoMitad(medida);
  const extremos = textoExtremos(medida);
  return {
    spec: {
      tipo: "puntos",
      formato,
      valores,
      recientes,
      dominio,
      mitad,
      radio,
      histograma,
      ...(cerca && { cerca }),
    },
    alto: altoPuntos(alto, dominio, cerca),
    lectura: `${mitadTexto}.${mitadTexto.startsWith("Todas") ? "" : ` Todas, ${extremos}.`}${textoCerca}${textoFuera}${textoLimite}${tope}`,
    descripcion: `${etiqueta}, ${entero(cifra.n)} compras: mediana ${valor(mitad.mediana)}; ${minuscula(mitadTexto)}${mitadTexto.startsWith("Todas") ? "" : `; todas ${extremos}`}${dominio.limite === null ? "" : `; la línea punteada es el límite de compra directa, ${q}`}${cerca === undefined ? "" : `; la escala empieza en ${valor(desde)}`}${fuera.length === 0 ? "" : `; fuera de la escala${sobre && `, de ${sobre}`}: ${fuera.join(" y ")}`}.`,
  };
}

/** Ofertas: una barra por número de ofertas, sobre todas las parecidas. */
export function barras(
  medida: Medida,
  conteo: ResumenParecidas["conteoOfertas"],
): ConGrafica | null {
  const mitad = mitadDe(medida.cifra);
  if (mitad === null || conteo.length === 0) {
    return null;
  }
  const total = conteo.reduce((suma, f) => suma + f.compras, 0);
  const comun = conteo.reduce((a, b) => (b.compras > a.compras ? b : a));
  const oferta = (k: number) => (k === 1 ? "1 oferta" : `${entero(k)} ofertas`);
  const compras = (k: number) =>
    k === 1 ? "1 compra" : `${entero(k)} compras`;
  return {
    spec: { tipo: "barras", conteo },
    alto: altoBarras(conteo.length),
    lectura:
      conteo.length === 1
        ? `Todas: ${oferta(comun.ofertas)} (${entero(total)} de ${entero(total)}).`
        : `Lo más común: ${oferta(comun.ofertas)}, en ${entero(comun.compras)} de ${entero(total)}. ${textoMitad(medida)}.`,
    descripcion: `${medida.etiqueta}, ${compras(total)}: mediana ${medida.valor(mitad.mediana)}; ${LISTA.format(conteo.map((f) => `${compras(f.compras)} con ${oferta(f.ofertas)}`))}.`,
  };
}
