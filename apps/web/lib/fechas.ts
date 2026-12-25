import { formatoDia, formatoHora } from "@radar-guatecompras/core/formato";

const DIA_MS = 24 * 60 * 60 * 1000;
/** La carga corre a las 6:02 a. m. y tarda unos 10 minutos; a las 7:00 ya debería estar. */
const LIMITE_CARGA = "07:00";

const MESES = "ene feb mar abr may jun jul ago sep oct nov dic".split(" ");

/** Día y hora en Guatemala (UTC-6 todo el año): «2026-11-28» y «03:30». */
function enGuatemala(fecha: Date): { dia: string; hora: string } {
  const iso = new Date(fecha.getTime() - 6 * 60 * 60 * 1000).toISOString();
  return { dia: iso.slice(0, 10), hora: iso.slice(11, 16) };
}

/** «Publicada hoy, 8:12 a. m.», «Publicada ayer», «Publicada el 25 nov». */
export function textoPublicada(iso: string | null, ahora: Date): string {
  if (iso === null) {
    return "Fecha de publicación no disponible";
  }
  const { dia } = enGuatemala(new Date(iso));
  if (dia === enGuatemala(ahora).dia) {
    return `Publicada hoy, ${formatoHora(iso)}`;
  }
  if (dia === enGuatemala(new Date(ahora.getTime() - DIA_MS)).dia) {
    return "Publicada ayer";
  }
  return `Publicada el ${Number(dia.slice(8))} ${MESES[Number(dia.slice(5, 7)) - 1]}`;
}

/** «Actualizado hoy, 28 de noviembre, a las 3:30 a. m.» o «Datos al …». */
export function textoActualizado(iso: string | null, ahora: Date): string {
  if (iso === null) {
    return "Sin fecha de actualización.";
  }
  if (enGuatemala(new Date(iso)).dia !== enGuatemala(ahora).dia) {
    return `Datos al ${formatoDia(iso)}.`;
  }
  const hora = formatoHora(iso);
  const union = hora.startsWith("1:") ? "a la" : "a las";
  // La hora ya termina en punto: «3:30 a. m.».
  return `Actualizado hoy, ${formatoDia(iso)}, ${union} ${hora}`;
}

/** La última carga correcta es de otro día y ya pasaron las 5:30 a. m. */
export function cargaAtrasada(iso: string | null, ahora: Date): boolean {
  if (iso === null) {
    return false;
  }
  const actual = enGuatemala(ahora);
  return (
    enGuatemala(new Date(iso)).dia < actual.dia && actual.hora >= LIMITE_CARGA
  );
}

/** «4 nov 2026», día en Guatemala. */
export function fechaCorta(iso: string): string {
  const { dia } = enGuatemala(new Date(iso));
  return `${Number(dia.slice(8))} ${MESES[Number(dia.slice(5, 7)) - 1]} ${dia.slice(0, 4)}`;
}

/** «28 nov 2026, 8:12 a. m.» en Guatemala. */
export function fechaHoraCorta(iso: string): string {
  return `${fechaCorta(iso)}, ${formatoHora(iso)}`;
}

const MESES_LARGOS =
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(
    " ",
  );

/**
 * Cifra de Inicio v4.2 desde AAAA-MM: «5 meses» + «de datos, de agosto a
 * diciembre de 2026». Sin meses cargados, null (Inicio dice el texto genérico).
 */
export function textoMeses(
  meses: readonly string[],
): { cifra: string; detalle: string } | null {
  const nombre = (mes: string, conAnio: boolean) =>
    `${MESES_LARGOS[Number(mes.slice(5, 7)) - 1]}${conAnio ? ` de ${mes.slice(0, 4)}` : ""}`;
  const primero = meses[0];
  const ultimo = meses.at(-1);
  if (primero === undefined || ultimo === undefined) {
    return null;
  }
  if (meses.length === 1) {
    return { cifra: "1 mes", detalle: `de datos, ${nombre(ultimo, true)}` };
  }
  const mismoAnio = primero.slice(0, 4) === ultimo.slice(0, 4);
  return {
    cifra: `${meses.length} meses`,
    detalle: `de datos, de ${nombre(primero, !mismoAnio)} a ${nombre(ultimo, true)}`,
  };
}

/** v6.2, junto al título: «Datos al 15 dic, 7:00 a. m.» en Guatemala. */
export function textoDatosAl(iso: string | null): string {
  if (iso === null) {
    return "Sin fecha de actualización";
  }
  const { dia } = enGuatemala(new Date(iso));
  return `Datos al ${Number(dia.slice(8))} ${MESES[Number(dia.slice(5, 7)) - 1]}, ${formatoHora(iso)}`;
}

/** «14 de diciembre», día en Guatemala. */
export function diaLargo(fecha: Date): string {
  const { dia } = enGuatemala(fecha);
  return `${Number(dia.slice(8))} de ${MESES_LARGOS[Number(dia.slice(5, 7)) - 1]}`;
}

/** «5:48 p. m.» en Guatemala. */
export { formatoHora };
