import {
  aCsv,
  CLAVES_FILTRO,
  leerAnalisis,
  MAX_FILAS_CSV,
  procesosAnalisis,
  valorFiltro,
} from "@radar-guatecompras/core/analisis";
import { leerActualizacion } from "@radar-guatecompras/core/consultas";
import { formatoFecha } from "@radar-guatecompras/core/formato";
import { obtenerPool } from "@/lib/db";
import { jsonError, registrarFallo } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * CSV de Explorar: los mismos filtros de /analisis, una fila por proceso,
 * con la fecha de corte y los filtros arriba (formato en el README).
 */
export async function GET(request: Request): Promise<Response> {
  const search = new URL(request.url).searchParams;
  // La pestaña y la página no cambian qué procesos entran: se ignoran.
  search.delete("pestana");
  search.delete("pagina");
  const leido = leerAnalisis(search);
  if (!leido.ok) {
    return jsonError(400, leido.error);
  }
  const { filtros } = leido;
  // El tramo de días sí cambia qué procesos entran.
  const descripcion = CLAVES_FILTRO.flatMap((c) => {
    const v = valorFiltro(filtros, c);
    return v === null ? [] : [`${c}=${v}`];
  });
  if (filtros.dias !== null) {
    descripcion.push(`dias=${filtros.dias}`);
  }
  try {
    const pool = obtenerPool();
    const [{ total, filas }, corte] = await Promise.all([
      procesosAnalisis(pool, filtros, MAX_FILAS_CSV),
      leerActualizacion(pool),
    ]);
    const csv = aCsv(filas, {
      corte: corte === null ? "fecha no registrada" : formatoFecha(corte),
      filtros:
        descripcion.length === 0
          ? "ninguno (todos los procesos adjudicados de los meses cargados)"
          : descripcion.join("; "),
      total,
    });
    const dia = (corte ?? new Date().toISOString()).slice(0, 10);
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="radar-analisis-${dia}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    registrarFallo("GET /analisis/csv", error);
    return jsonError(500, "No se pudo consultar la base");
  }
}
