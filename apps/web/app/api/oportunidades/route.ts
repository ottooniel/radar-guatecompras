import { mensajePalabrasVacias } from "@radar-guatecompras/core/consultas";
import { urlGuatecompras } from "@radar-guatecompras/core/formato";
import { patronesDe } from "@radar-guatecompras/core/modalidades";
import {
  buscarAbiertas,
  type CompraAbierta,
} from "@radar-guatecompras/core/oportunidades";
import {
  leerBandeja,
  type VistaBandeja,
} from "@radar-guatecompras/core/parametros";
import { leerAhora } from "@/lib/ahora";
import { obtenerPool } from "@/lib/db";
import {
  CACHE_ABIERTAS,
  jsonCacheable,
  jsonError,
  registrarFallo,
} from "@/lib/http";
import {
  parecidasAJson,
  plazoAJson,
  tituloPublico,
  urlRadar,
} from "@/lib/json-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const LIMITE_OMISION = 10;
const LIMITE_MAX = 20;
const LIMITE_INVALIDO = "El límite va de 1 a 20";

/**
 * Compras abiertas para el MCP. Los mismos parámetros que la bandeja
 * (q, excluir, departamento, rubro, unidad y modalidad repetibles, vista, pagina),
 * sin nog: las guardadas viven en el navegador. Sin grupo: la API no junta compras casi
 * iguales. limit va de 1 a 20; si falta, son 10.
 */
export async function GET(request: Request): Promise<Response> {
  const search = new URL(request.url).searchParams;
  if (search.getAll("nog").some((valor) => valor.trim() !== "")) {
    return jsonError(400, "Esta API no lista guardadas: viven en el navegador");
  }
  if ((search.get("vista") ?? "").trim() === "guardadas") {
    return jsonError(
      400,
      "La pestaña guardadas no está en esta API: viven en el navegador",
    );
  }
  if (search.has("grupo")) {
    return jsonError(
      400,
      "Esta API no junta compras casi iguales: cada compra viene en su fila",
    );
  }
  const limite = leerLimite(search);
  if (!limite.ok) {
    return jsonError(400, limite.error);
  }
  const leido = leerBandeja(search);
  if (!leido.ok) {
    return jsonError(400, leido.error);
  }
  const { busqueda } = leido;
  try {
    const pagina = await buscarAbiertas(obtenerPool(), {
      q: busqueda.q,
      departamentos: busqueda.departamentos,
      excluir: busqueda.excluir,
      rubros: busqueda.rubros,
      unidades: busqueda.unidades,
      modalidades: patronesDe(busqueda.modalidades),
      soloNuevas: busqueda.vista === "nuevas",
      pagina: busqueda.pagina,
      limit: limite.limit,
      ahora: leerAhora(),
    });
    const aviso =
      pagina.consultaVacia && busqueda.q !== null
        ? mensajePalabrasVacias(busqueda.q)
        : null;
    return jsonCacheable(
      {
        filtros: {
          q: busqueda.q,
          excluir: busqueda.excluir,
          departamento: busqueda.departamentos,
          // Solo si vienen: sin ellos la respuesta no cambia.
          ...(busqueda.rubros.length > 0 && { rubro: busqueda.rubros }),
          ...(busqueda.unidades.length > 0 && { unidad: busqueda.unidades }),
          ...(busqueda.modalidades.length > 0 && {
            modalidad: busqueda.modalidades,
          }),
          vista: busqueda.vista,
          pagina: busqueda.pagina,
          limit: limite.limit,
        },
        // total es el de la vista pedida. buscarAbiertas.total cuenta todas
        // las que coinciden, también cuando la lista es solo las nuevas.
        total: totalDeVista(busqueda.vista, pagina),
        nuevas: pagina.nuevas,
        meses: pagina.meses,
        aviso,
        compras: pagina.compras.map((compra) =>
          compraAJson(compra, request.url),
        ),
      },
      CACHE_ABIERTAS,
    );
  } catch (error) {
    registrarFallo("GET /api/oportunidades", error);
    return jsonError(500, "No se pudo consultar la base");
  }
}

function totalDeVista(
  vista: VistaBandeja,
  pagina: { total: number; nuevas: number },
): number {
  switch (vista) {
    case "nuevas":
      return pagina.nuevas;
    case "todas":
      return pagina.total;
    case "guardadas":
      return pagina.total;
    default: {
      const agotado: never = vista;
      throw new Error(`Vista no contemplada: ${String(agotado)}`);
    }
  }
}

function leerLimite(
  search: URLSearchParams,
): { ok: true; limit: number } | { ok: false; error: string } {
  const todos = search.getAll("limit");
  if (todos.length > 1) {
    return { ok: false, error: "El enlace trae dos veces el límite" };
  }
  const crudo = todos[0]?.trim() ?? "";
  if (crudo === "") {
    return { ok: true, limit: LIMITE_OMISION };
  }
  if (!/^\d{1,4}$/.test(crudo)) {
    return { ok: false, error: LIMITE_INVALIDO };
  }
  const limit = Number(crudo);
  if (limit < 1 || limit > LIMITE_MAX) {
    return { ok: false, error: LIMITE_INVALIDO };
  }
  return { ok: true, limit };
}

function compraAJson(compra: CompraAbierta, peticion: string) {
  return {
    nog: compra.nog,
    titulo: tituloPublico(compra.titulo),
    entidad: tituloPublico(compra.entidad),
    unidad: tituloPublico(compra.unidad),
    departamento: compra.departamento,
    modalidad: compra.modalidad,
    fecha_publicacion: compra.fechaPublicacion,
    // Solo si viene: sin ella la respuesta no cambia.
    ...(compra.cierrePublicado !== null && {
      cierre_publicado: compra.cierrePublicado,
    }),
    nueva: compra.nueva,
    coincide: compra.coincide,
    plazo: plazoAJson(compra.plazo),
    parecidas: parecidasAJson(compra.parecidas),
    url_radar: urlRadar(peticion, `/oportunidades/${compra.nog}`),
    url_guatecompras: urlGuatecompras(compra.nog),
  };
}
