import { urlGuatecompras } from "@radar-guatecompras/core/formato";
import { DIAS_PUBLICACION_ABIERTA } from "@radar-guatecompras/core/modalidades";
import type { CierreOfertas } from "@radar-guatecompras/core/consultas";
import {
  MAX_PARECIDAS,
  obtenerDetalleOportunidad,
} from "@radar-guatecompras/core/oportunidades";
import { leerNog } from "@radar-guatecompras/core/parametros";
import { leerAhora } from "@/lib/ahora";
import { obtenerPool } from "@/lib/db";
import {
  CACHE_ABIERTAS,
  jsonCacheable,
  jsonError,
  registrarFallo,
} from "@/lib/http";
import {
  cifraAJson,
  plazoAJson,
  proveedorPublico,
  tituloPublico,
  urlRadar,
} from "@/lib/json-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Detalle de una compra abierta: plazo habitual de la unidad y compras
 * parecidas (hasta MAX_PARECIDAS, con su NOG). Un NOG que no está cargado o
 * que no es una compra abierta responde 404.
 */
export async function GET(
  request: Request,
  contexto: { params: Promise<{ nog: string }> },
): Promise<Response> {
  const { nog } = await contexto.params;
  const leido = leerNog(nog);
  if (!leido.ok) {
    return jsonError(400, leido.error);
  }
  try {
    const detalle = await obtenerDetalleOportunidad(obtenerPool(), leido.nog, {
      ahora: leerAhora(),
    });
    if (detalle === null) {
      return jsonError(
        404,
        "No existe un proceso con ese NOG en los meses cargados",
      );
    }
    if (!detalle.abierta) {
      return jsonError(
        404,
        `Ese NOG no es una compra abierta. Solo entran concursos vigentes, con plazo de ofertas, que no han cerrado según la fecha publicada; si no la publican, solo los de los últimos ${DIAS_PUBLICACION_ABIERTA} días`,
      );
    }
    const { ficha } = detalle;
    const cierre = cierreAJson(ficha.cierre);
    return jsonCacheable(
      {
        nog: ficha.nog,
        titulo: tituloPublico(ficha.titulo),
        entidad: tituloPublico(ficha.comprador.nombre),
        unidad: tituloPublico(ficha.comprador.unidadNombre),
        departamento: ficha.comprador.departamento,
        modalidad: ficha.modalidad,
        estado: ficha.estado,
        fecha_publicacion: ficha.fechaPublicacion,
        // Solo si viene: sin ella la respuesta no cambia.
        ...(ficha.cierrePublicado !== null && {
          cierre_publicado: ficha.cierrePublicado,
        }),
        cierre_ofertas: cierre.cierre_ofertas,
        cierre_estado: cierre.cierre_estado,
        categoria_aprox: ficha.categoriaAprox,
        meses: detalle.meses,
        plazo: plazoAJson(detalle.plazo),
        parecidas:
          detalle.parecidas === null
            ? null
            : {
                n: detalle.parecidas.n,
                montos: cifraAJson(detalle.parecidas.montos),
                ofertas: cifraAJson(detalle.parecidas.ofertas),
                dias_evaluacion: cifraAJson(detalle.parecidas.diasEvaluacion),
                compras: detalle.parecidas.lista
                  .slice(0, MAX_PARECIDAS)
                  .map((compra) => ({
                    nog: compra.nog,
                    titulo: tituloPublico(compra.titulo),
                    adjudicada: compra.adjudicada,
                    proveedores: compra.proveedores.flatMap((nombre) => {
                      const publico = proveedorPublico(nombre);
                      return publico === null ? [] : [publico];
                    }),
                    dias_evaluacion: compra.diasEvaluacion,
                    ofertas: compra.ofertas,
                    monto_gtq: compra.montoGtq,
                    url_radar: urlRadar(
                      request.url,
                      `/oportunidades/${compra.nog}`,
                    ),
                    url_guatecompras: urlGuatecompras(compra.nog),
                  })),
              },
        url_radar: urlRadar(request.url, `/oportunidades/${ficha.nog}`),
        url_guatecompras: urlGuatecompras(ficha.nog),
      },
      CACHE_ABIERTAS,
    );
  } catch (error) {
    registrarFallo("GET /api/oportunidades/[nog]", error);
    return jsonError(500, "No se pudo consultar la base");
  }
}

function cierreAJson(cierre: CierreOfertas): {
  cierre_ofertas: string | null;
  cierre_estado: CierreOfertas["tipo"];
} {
  switch (cierre.tipo) {
    case "deducido":
      return { cierre_ofertas: cierre.fecha, cierre_estado: "deducido" };
    case "vigente":
      return { cierre_ofertas: null, cierre_estado: "vigente" };
    case "no_aplica":
      return { cierre_ofertas: null, cierre_estado: "no_aplica" };
    case "sin_dato":
      return { cierre_ofertas: null, cierre_estado: "sin_dato" };
    default: {
      const agotado: never = cierre;
      throw new Error(`Cierre no contemplado: ${String(agotado)}`);
    }
  }
}
