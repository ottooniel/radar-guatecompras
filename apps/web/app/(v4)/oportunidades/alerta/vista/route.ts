import { esquemaFiltros } from "@radar-guatecompras/core/alerta-borrador";
import {
  consultaDeAlerta,
  filtrosGuardados,
  vistaPrevia,
} from "@radar-guatecompras/core/alertas";
import { textoCierre } from "@radar-guatecompras/core/cierre";
import { buscarAbiertas } from "@radar-guatecompras/core/oportunidades";
import { aTitulo } from "@radar-guatecompras/core/titulo";
import type { RespuestaDeVista } from "@/components/v4/alerta/VistaPrevia";
import { leerAhora } from "@/lib/ahora";
import { modalidadDe, quien } from "@/lib/compras";
import { obtenerPool } from "@/lib/db";
import { alertasAbiertas, AVISO_APAGADAS } from "@/lib/env";
import { jsonError, registrarFallo } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_CONCURSOS = 5;

/** Nadie la lee: quien pidió ya cambió el formulario. 499, como en nginx. */
const cancelada = () => new Response(null, { status: 499 });

/** Vista previa de una alerta sin guardar. POST por el tamaño de los filtros. */
export async function POST(request: Request): Promise<Response> {
  if (!alertasAbiertas()) {
    return jsonError(404, AVISO_APAGADAS);
  }
  const cuerpo: unknown = await request.json().catch(() => null);
  if (request.signal.aborted) {
    return cancelada();
  }
  const leido = esquemaFiltros.safeParse(cuerpo);
  if (!leido.success) {
    return jsonError(400, "Revisa los filtros de la alerta");
  }
  try {
    const db = obtenerPool();
    const ahora = leerAhora();
    // En serie: en producción el pool tiene una sola conexión.
    // La misma consulta que hace la bandeja de la alerta ya guardada.
    const abiertas = await buscarAbiertas(db, {
      ...consultaDeAlerta(filtrosGuardados(leido.data)),
      // Y con las casi iguales en una fila, para que no llenen la lista.
      agrupar: true,
      orden: "relevancia",
      pagina: 1,
      limit: MAX_CONCURSOS,
      ahora,
    });
    if (request.signal.aborted) {
      return cancelada();
    }
    if (abiertas.consultaVacia) {
      return Response.json({ consultaVacia: true } satisfies RespuestaDeVista);
    }
    const pasadas = await vistaPrevia(db, leido.data, ahora);
    return Response.json({
      total: pasadas.total,
      porSemana: pasadas.porSemana,
      abiertos: abiertas.total,
      concursos: abiertas.compras.map((c) => ({
        nog: c.nog,
        titulo: aTitulo(c.titulo) || "Título no publicado",
        quien: quien(c),
        modalidad: modalidadDe(c),
        cierre: textoCierre(c.cierrePublicado, ahora)
          .split(" · ")[0]!
          .replace(/^C(?=ierra )/u, c.cierresDistintos ? "El primero c" : "C"),
        iguales: Math.max(c.casiIguales - 1, 0),
        enProductos: c.enTitulo ? [] : c.coincide,
      })),
    } satisfies RespuestaDeVista);
  } catch (error) {
    if (request.signal.aborted) {
      return cancelada();
    }
    registrarFallo("POST /oportunidades/alerta/vista", error);
    return jsonError(500, "No se pudo consultar la base");
  }
}
