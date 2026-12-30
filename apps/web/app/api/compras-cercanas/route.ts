import {
  GRUPOS_POR_PAGINA,
  leerAnalisis,
} from "@radar-guatecompras/core/analisis";
import {
  avisoTopeCercanas,
  gruposCercanos,
  gruposDeNog,
} from "@radar-guatecompras/core/compras-cercanas";
import { obtenerPool } from "@/lib/db";
import { jsonCacheable, jsonError, registrarFallo } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Compras cercanas para el MCP (docs/referencia.md): los filtros de /analisis (validados
 * con zod en leerAnalisis), ventana=0|7 y pagina (10 grupos por página, en
 * acumulado como en Explorar). Con ?nog=, los grupos de ese NOG.
 */
export async function GET(request: Request): Promise<Response> {
  const search = new URL(request.url).searchParams;
  const nog = search.get("nog");
  if (nog !== null && !/^\d{1,18}$/.test(nog)) {
    return jsonError(400, "El NOG va en números");
  }
  const leido = leerAnalisis(search);
  if (!leido.ok) {
    return jsonError(400, leido.error);
  }
  const { filtros } = leido;
  try {
    const pool = obtenerPool();
    if (nog !== null) {
      return jsonCacheable({ nog, grupos: await gruposDeNog(pool, nog) });
    }
    const { total, compras, grupos } = await gruposCercanos(
      pool,
      filtros,
      filtros.ventana,
      GRUPOS_POR_PAGINA * filtros.pagina,
    );
    // total: todos los grupos que cumplen los filtros, aunque se muestren
    // menos; aviso, si no se pueden ver todos (más de 500).
    return jsonCacheable({
      ventana: filtros.ventana,
      total,
      mostrados: grupos.length,
      aviso: avisoTopeCercanas(total, grupos.length, compras),
      grupos,
    });
  } catch (error) {
    registrarFallo("GET /api/compras-cercanas", error);
    return jsonError(500, "No se pudo consultar la base");
  }
}
