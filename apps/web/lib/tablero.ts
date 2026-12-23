import type { Pool } from "pg";
import { unstable_cache } from "next/cache";
import {
  agruparPor,
  leerAnalisis,
  resumenAnalisis,
  type Opcion,
} from "@radar-guatecompras/core/analisis";
import { buscarAbiertas } from "@radar-guatecompras/core/oportunidades";
import { cifrasTablero } from "../../../packages/core/src/tablero-analisis";
import { obtenerPool } from "./db";
import { leerAhora } from "./ahora";
import { leerActualizacionSegura } from "./actualizacion";

// buscarAbiertas pide filas y conteo en paralelo, incluso con limit 0.
// Serializa también esas llamadas sin alterar el pool compartido.
export function enSerie(db: Pool): Pool {
  let turno = Promise.resolve();
  const consultas = Object.create(db) as Pool;
  consultas.query = ((...args: Parameters<Pool["query"]>) => {
    const resultado = turno.then(() => db.query(...args));
    turno = resultado.then(
      () => undefined,
      () => undefined,
    );
    return resultado;
  }) as Pool["query"];
  return consultas;
}

export function registrarErrorTablero(origen: string, error: unknown) {
  const mensaje = error instanceof Error ? error.message : "Error desconocido";
  console.error(
    origen,
    /postgres(?:ql)?:\/\/|password\s*=/i.test(mensaje)
      ? "Error de conexión"
      : mensaje,
  );
}

const diario = { revalidate: 86400 };
const contarAbiertas = unstable_cache(
  async (modalidad: string | null) => {
    const db = obtenerPool();
    const abiertas = await buscarAbiertas(enSerie(db), {
      pagina: 1,
      limit: 0,
      ahora: leerAhora(),
      modalidades: modalidad ? [modalidad.replace(/[\\%_]/gu, "\\$&")] : [],
    });

    return abiertas.total;
  },
  ["abiertas-tablero"],
  { revalidate: 600 },
);

const cargar = unstable_cache(
  async (fecha: string, modalidad: string | null) => {
    const db = obtenerPool();
    const lectura = leerAnalisis(
      new URLSearchParams(modalidad ? { modalidad } : {}),
    );
    if (!lectura.ok) throw new Error(lectura.error);
    const { filtros } = lectura;
    const cifras = await cifrasTablero(db, modalidad);
    const resumen = await resumenAnalisis(db, filtros);
    const unidades = await agruparPor(db, filtros, "unidad", 10);
    const nombres = await db.query<Opcion>(
      `SELECT valor, (SELECT buyer_name FROM tenders WHERE buyer_nit=valor AND buyer_name IS NOT NULL LIMIT 1) nombre FROM unnest($1::text[]) AS claves(valor)`,
      [cifras.entidades.map((e) => e.clave)],
    );
    const entidadesUnidad = await db.query<Opcion>(
      `SELECT valor, (SELECT buyer_name FROM tenders WHERE unit_gcuc=valor AND buyer_name IS NOT NULL LIMIT 1) nombre FROM unnest($1::text[]) AS claves(valor)`,
      [unidades.grupos.map((u) => u.clave)],
    );
    const porUnidad = new Map(
      entidadesUnidad.rows.map((x) => [x.valor, x.nombre]),
    );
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
      unidades: unidades.grupos.map((u) => ({
        ...u,
        entidad: porUnidad.get(u.clave) ?? null,
      })),
    };
  },
  ["cifras-tablero"],
  diario,
);

export async function leerTablero(modalidad: string | null) {
  const fecha = await leerActualizacionSegura();
  if (fecha === null) throw new Error("Falta la fecha de carga");
  const completo = await cargar(fecha, null);
  const lista = completo.modalidades.flatMap((m) =>
    m.clave && m.n ? [m.clave] : [],
  );
  if (modalidad !== null && !lista.includes(modalidad)) return null;
  const datos = modalidad ? await cargar(fecha, modalidad) : completo;
  const abiertas = await contarAbiertas(modalidad);
  return { ...datos, lista, abiertas };
}
export type DatosTablero = NonNullable<Awaited<ReturnType<typeof leerTablero>>>;
