import {
  LIMITE_COMPRA_DIRECTA_GTQ as LIMITE,
  type GrupoCercano,
} from "@radar-guatecompras/core/compras-cercanas";
import { formatoMonto, UMBRAL_MIN_GTQ } from "@radar-guatecompras/core/formato";

/** Textos de «Compras cercanas», en Explorar y en la ficha. */

const MESES = "ene feb mar abr may jun jul ago sep oct nov dic".split(" ");
const numero = (n: number) => n.toLocaleString("en-US");

/** «jul 2026», de AAAA-MM. */
export function mesCorto(mes: string): string {
  return `${MESES[Number(mes.slice(5, 7)) - 1] ?? mes} ${mes.slice(0, 4)}`;
}

/** «18 nov 2026», de AAAA-MM-DD. */
export function diaCorto(dia: string): string {
  return `${Number(dia.slice(8, 10))} ${mesCorto(dia.slice(0, 7))}`;
}

/** «6 compras el 18 nov 2026», «453 compras del 19 nov al 2 dic 2026». */
export function textoFechasGrupo(
  g: Pick<GrupoCercano, "n" | "desde" | "hasta">,
): string {
  const compras = `${numero(g.n)} compras`;
  if (g.desde === g.hasta) {
    return `${compras} el ${diaCorto(g.desde)}`;
  }
  const inicio =
    g.desde.slice(0, 4) === g.hasta.slice(0, 4)
      ? diaCorto(g.desde).slice(0, -5)
      : diaCorto(g.desde);
  return `${compras} del ${inicio} al ${diaCorto(g.hasta)}`;
}

/** «cada una por Q88,972.80» o «mediana Q…, de Q… a Q…». */
export function textoMontoTipico(
  g: Pick<GrupoCercano, "minimoGtq" | "maximoGtq" | "medianaGtq">,
): string {
  const q = (v: string) => formatoMonto(v) ?? v;
  return g.minimoGtq === g.maximoGtq
    ? `cada una por ${q(g.minimoGtq)}`
    : `mediana ${q(g.medianaGtq)}, de ${q(g.minimoGtq)} a ${q(g.maximoGtq)}`;
}

/** «6 de 6 entre Q85,000 y Q90,000». */
export function textoCerca(g: Pick<GrupoCercano, "n" | "cerca">): string {
  return `${numero(g.cerca)} de ${numero(g.n)} entre Q${UMBRAL_MIN_GTQ.toLocaleString("en-US")} y Q${LIMITE.toLocaleString("en-US")}`;
}

export const AVISO_CERCANAS =
  "Esto es un indicador, no una acusación. Varias compras cercanas pueden tener razones legales; revisa los documentos de cada NOG en Guatecompras antes de sacar conclusiones.";
