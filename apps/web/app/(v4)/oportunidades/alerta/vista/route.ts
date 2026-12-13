import { esquemaFiltros } from "@radar-guatecompras/core/alerta-borrador";
import { vistaPrevia } from "@radar-guatecompras/core/alertas";
import { leerAhora } from "@/lib/ahora";
import { obtenerPool } from "@/lib/db";
import { alertasAbiertas, AVISO_APAGADAS } from "@/lib/env";
import { jsonError, registrarFallo } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Vista previa de una alerta sin guardar. POST por el tamaño de los filtros. */
export async function POST(request: Request): Promise<Response> {
  if (!alertasAbiertas()) {
    return jsonError(404, AVISO_APAGADAS);
  }
  const leido = esquemaFiltros.safeParse(
    await request.json().catch(() => null),
  );
  if (!leido.success) {
    return jsonError(400, "Revisa los filtros de la alerta");
  }
  try {
    return Response.json(
      await vistaPrevia(obtenerPool(), leido.data, leerAhora()),
    );
  } catch (error) {
    registrarFallo("POST /oportunidades/alerta/vista", error);
    return jsonError(500, "No se pudo consultar la base");
  }
}
