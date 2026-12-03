import {
  aCsv,
  aCsvAdjudicaciones,
  adjudicacionesCsv,
  CLAVES_FILTRO,
  leerAnalisis,
  leerFormatoCsv,
  MAX_FILAS_CSV,
  procesosCsv,
  valorFiltro,
} from "@radar-guatecompras/core/analisis";
import { leerActualizacion } from "@radar-guatecompras/core/consultas";
import { formatoFecha } from "@radar-guatecompras/core/formato";
import { obtenerPool } from "@/lib/db";
import { jsonError, registrarFallo } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * CSV de Explorar: los mismos filtros de /analisis, una fila por proceso o,
 * con ?por=adjudicacion, una por proveedor adjudicado. Fecha de corte,
 * universo y filtros arriba (formato en el README).
 */
export async function GET(request: Request): Promise<Response> {
  const search = new URL(request.url).searchParams;
  // La pestaña y la página no cambian qué procesos entran: se ignoran.
  search.delete("pestana");
  search.delete("pagina");
  const formato = leerFormatoCsv(search);
  if (!formato.ok) {
    return jsonError(400, formato.error);
  }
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
    const corte = await leerActualizacion(pool);
    const meta = {
      corte: corte === null ? "fecha no registrada" : formatoFecha(corte),
      filtros:
        descripcion.length === 0
          ? "ninguno (todos los procesos adjudicados de los meses cargados)"
          : descripcion.join("; "),
    };
    let csv: string;
    if (formato.por === "adjudicacion") {
      const { total, procesos, filas } = await adjudicacionesCsv(
        pool,
        filtros,
        MAX_FILAS_CSV,
      );
      csv = aCsvAdjudicaciones(filas, { ...meta, total, procesos });
    } else {
      const { total, filas } = await procesosCsv(pool, filtros, MAX_FILAS_CSV);
      csv = aCsv(filas, { ...meta, total });
    }
    const dia = (corte ?? new Date().toISOString()).slice(0, 10);
    const nombre =
      formato.por === "adjudicacion"
        ? "radar-adjudicaciones"
        : "radar-analisis";
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${nombre}-${dia}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    registrarFallo("GET /analisis/csv", error);
    return jsonError(500, "No se pudo consultar la base");
  }
}
