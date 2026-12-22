import { diaEnGuatemala, formatoEntero, formatoHora } from "./formato";
import {
  MODALIDAD_COMPRA_DIRECTA,
  MODALIDADES_ABIERTAS,
  yaCerro,
} from "./modalidades";

/**
 * Cierre publicado de la compra `t` (tenders), o NULL. Única definición.
 *
 * Desde fines de noviembre de 2026 Guatecompras publica en
 * `tenderPeriod.endDate` (tender_end) hasta cuándo se puede ofertar, pero solo
 * sirve mientras el proceso está «Vigente»: en los que ya cerraron puede ser la
 * fecha de adjudicación y manda `cierre_ofertas`. Las compras publicadas antes
 * del cambio no la traen.
 */
export const CIERRE_PUBLICADO = `(
  CASE
    WHEN t.status_detail = 'Vigente'
      AND t.method_detail ILIKE ANY (ARRAY[${MODALIDADES_ABIERTAS.map((m) => `'${m}'`).join(", ")}])
      AND t.tender_end > t.date_published
      THEN t.tender_end
  END
)`;

/** $6 = ahora (baseDeCompras). Sin fecha publicada, la compra sigue visible. */
export const SIN_CERRAR = `(${CIERRE_PUBLICADO} > $6::timestamptz) IS NOT FALSE`;

const MESES = "ene feb mar abr may jun jul ago sep oct nov dic".split(" ");
const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * «23 dic, 9:00 a. m.» en Guatemala; con el año si no es el de `ahora`:
 * «31 ago 2027, 8:30 a. m.».
 */
export function fechaDeCierre(iso: string, ahora: Date): string {
  const [anio, mes, dia] = diaEnGuatemala(new Date(iso)).split("-");
  const otro = anio === diaEnGuatemala(ahora).slice(0, 4) ? "" : ` ${anio}`;
  return `${Number(dia)} ${MESES[Number(mes) - 1]}${otro}, ${formatoHora(iso)}`;
}

export const SIN_FECHA_DE_CIERRE =
  "Fecha de cierre: consúltala en Guatecompras";

/**
 * Fuera de la compra directa, Guatecompras publica además una «Fecha de
 * presentación de ofertas» que puede ser antes del cierre (30 minutos en los
 * NOG 32965311 y 32739559). Radar no la muestra: solo avisa.
 */
export const AVISO_PRESENTACION =
  "La hora de presentación puede ser antes: revísala en Guatecompras.";

/** Para una compra con cierre publicado. */
export function avisaPresentacion(modalidad: string | null): boolean {
  return modalidad?.includes(MODALIDAD_COMPRA_DIRECTA) !== true;
}

/**
 * «Cierra hoy, 2:00 p. m.», «Cierra mañana, 8:00 a. m.» o «Cierra el 23 dic,
 * 9:00 a. m. · te quedan 2 días». Los días son del calendario de Guatemala, no
 * bloques de 24 horas.
 */
export function textoCierre(iso: string | null, ahora: Date): string {
  if (iso === null) {
    return SIN_FECHA_DE_CIERRE;
  }
  const dia = diaEnGuatemala(new Date(iso));
  const hoy = diaEnGuatemala(ahora);
  if (yaCerro(iso, ahora)) {
    return `Cerró el ${fechaDeCierre(iso, ahora)}`;
  }
  const dias = Math.round((Date.parse(dia) - Date.parse(hoy)) / DIA_MS);
  if (dias === 0) {
    return `Cierra hoy, ${formatoHora(iso)}`;
  }
  if (dias === 1) {
    return `Cierra mañana, ${formatoHora(iso)}`;
  }
  return `Cierra el ${fechaDeCierre(iso, ahora)} · te quedan ${formatoEntero(dias)} días`;
}
