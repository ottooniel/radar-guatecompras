import { unstable_cache } from "next/cache";
import {
  agruparPor,
  leerAnalisis,
  resumenAnalisis,
  SQL_OPCIONES,
  type Opcion,
} from "@radar-guatecompras/core/analisis";
import { buscarAbiertas } from "@radar-guatecompras/core/oportunidades";
import { cifrasTablero } from "../../../packages/core/src/tablero-analisis";
import { obtenerPool } from "./db";
import { leerAhora } from "./ahora";
import { leerActualizacionSegura } from "./actualizacion";

const diario = { revalidate: 86400 };
const opciones = unstable_cache(
  async (fecha: string) => {
    if (!fecha) throw new Error("Falta la fecha de carga");
    const db = obtenerPool();
    const { rows } = await db.query<Opcion>(SQL_OPCIONES.modalidades);
    return rows.map((r) => r.valor);
  },
  ["modalidades-tablero"],
  diario,
);

const cargar = unstable_cache(
  async (fecha: string, modalidad: string | null) => {
    const db = obtenerPool();
    const lectura = leerAnalisis(
      new URLSearchParams(modalidad ? { modalidad } : {}),
    );
    if (!lectura.ok) throw new Error(lectura.error);
    const { filtros } = lectura;
    const [cifras, resumen, unidades, abiertas, nombres] = await Promise.all([
      cifrasTablero(db, modalidad),
      resumenAnalisis(db, filtros),
      agruparPor(db, filtros, "unidad", 10),
      buscarAbiertas(db, {
        pagina: 1,
        limit: 0,
        ahora: leerAhora(),
        modalidades: modalidad ? [modalidad.replace(/[\\%_]/gu, "\\$&")] : [],
      }),
      db.query<Opcion>(SQL_OPCIONES.entidades),
    ]);
    const mapa = new Map(nombres.rows.map((x) => [x.valor, x.nombre]));
    return {
      ...cifras,
      entidades: cifras.entidades.map((e) => ({
        ...e,
        nombre: mapa.get(e.clave) ?? null,
      })),
      fecha,
      modalidad,
      resumen,
      unidades: unidades.grupos,
      abiertas: abiertas.total,
    };
  },
  ["cifras-tablero"],
  diario,
);

export async function leerTablero(modalidad: string | null) {
  const fecha = await leerActualizacionSegura();
  if (fecha === null) throw new Error("Falta la fecha de carga");
  const lista = await opciones(fecha);
  if (modalidad !== null && !lista.includes(modalidad)) return null;
  return { ...(await cargar(fecha, modalidad)), lista };
}
export type DatosTablero = NonNullable<Awaited<ReturnType<typeof leerTablero>>>;
