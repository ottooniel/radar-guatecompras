import {
  agruparPor,
  leerAnalisis,
  opcionesAnalisis,
  procesosAnalisis,
  resumenAnalisis,
  type Agrupacion,
  type FiltrosAnalisis,
  type Grupo,
  type ProcesoFila,
  type ResumenAnalisis,
} from "@radar-guatecompras/core/analisis";
import { mensajePalabrasVacias } from "@radar-guatecompras/core/consultas";
import { recortar, urlGuatecompras } from "@radar-guatecompras/core/formato";
import { obtenerPool } from "@/lib/db";
import { jsonCacheable, jsonError, registrarFallo } from "@/lib/http";
import {
  NOTA_ANALISIS,
  POR_PAGINA_API,
  proveedorPublico,
  tituloPublico,
  urlRadar,
} from "@/lib/json-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Explorar en JSON para el MCP. Los filtros de /analisis, más pestana
 * (procesos, unidad, proveedor o producto) y pagina. «cercanas» no vive
 * aquí: va a /api/compras-cercanas. Cada página trae 20 filas; la consulta
 * pide el acumulado y aquí se cortan las páginas anteriores.
 */
export async function GET(request: Request): Promise<Response> {
  const search = new URL(request.url).searchParams;
  if (presente(search, "dias")) {
    return jsonError(400, "Esta API no filtra por tramo de días");
  }
  if (presente(search, "ventana")) {
    return jsonError(
      400,
      "La ventana es de compras cercanas: usa /api/compras-cercanas",
    );
  }
  const leido = leerAnalisis(search);
  if (!leido.ok) {
    return jsonError(400, leido.error);
  }
  const { filtros } = leido;
  if (filtros.pestana === "cercanas") {
    return jsonError(
      400,
      "Las compras cercanas están en /api/compras-cercanas",
    );
  }
  try {
    const pool = obtenerPool();
    if (filtros.modalidad !== null) {
      const opciones = await opcionesAnalisis(pool);
      if (!opciones.modalidades.includes(filtros.modalidad)) {
        return jsonError(
          400,
          `La modalidad “${recortar(filtros.modalidad)}” no está en los meses cargados`,
        );
      }
    }
    const limite = POR_PAGINA_API * filtros.pagina;
    if (filtros.pestana === "procesos") {
      const [resumen, lista] = await Promise.all([
        resumenAnalisis(pool, filtros),
        procesosAnalisis(pool, filtros, limite),
      ]);
      return jsonCacheable({
        ...base(filtros, resumen),
        total: lista.total,
        procesos: recortarPagina(lista.filas, filtros.pagina).map((fila) =>
          procesoAJson(fila, request.url),
        ),
      });
    }
    const pestana = filtros.pestana;
    const [resumen, lista] = await Promise.all([
      resumenAnalisis(pool, filtros),
      agruparPor(pool, filtros, pestana, limite),
    ]);
    return jsonCacheable({
      ...base(filtros, resumen),
      total: lista.total,
      sin_grupo: lista.sinGrupo,
      grupos: recortarPagina(lista.grupos, filtros.pagina).map((grupo) =>
        grupoAJson(grupo, pestana),
      ),
    });
  } catch (error) {
    registrarFallo("GET /api/analisis", error);
    return jsonError(500, "No se pudo consultar la base");
  }
}

function presente(search: URLSearchParams, clave: string): boolean {
  return search.getAll(clave).some((valor) => valor.trim() !== "");
}

function recortarPagina<T>(filas: readonly T[], pagina: number): T[] {
  const desde = (pagina - 1) * POR_PAGINA_API;
  return filas.slice(desde, desde + POR_PAGINA_API);
}

function base(filtros: FiltrosAnalisis, resumen: ResumenAnalisis) {
  return {
    filtros: {
      q: filtros.q,
      entidad: filtros.entidad,
      unidad: filtros.unidad,
      modalidad: filtros.modalidad,
      rubro: filtros.rubro,
      departamento: filtros.departamento,
      proveedor: filtros.proveedor,
      codigo_igss: filtros.codigoIgss,
      desde: filtros.desde,
      hasta: filtros.hasta,
      pestana: filtros.pestana,
      pagina: filtros.pagina,
    },
    resumen: {
      n: resumen.n,
      dias: resumen.dias,
      ofertas: resumen.ofertas,
      monto: resumen.monto,
      grupos: resumen.grupos,
    },
    aviso:
      resumen.consultaVacia && filtros.q !== null
        ? mensajePalabrasVacias(filtros.q)
        : null,
    nota: NOTA_ANALISIS,
  };
}

function procesoAJson(fila: ProcesoFila, peticion: string) {
  return {
    nog: fila.nog,
    tipo_numero: fila.tipoNumero,
    titulo: tituloPublico(fila.titulo),
    estado: fila.estado,
    entidad: tituloPublico(fila.entidad),
    unidad: tituloPublico(fila.unidad),
    cierre: fila.cierre,
    adjudicacion: fila.adjudicacion,
    dias_evaluacion: fila.diasEvaluacion,
    ofertas: fila.ofertas,
    oferta_min_gtq: fila.ofertaMinGtq,
    oferta_max_gtq: fila.ofertaMaxGtq,
    monto_gtq: fila.montoGtq,
    url_radar: urlRadar(peticion, `/analisis/proceso/${fila.nog}`),
    url_guatecompras: urlGuatecompras(fila.nog),
  };
}

function grupoAJson(grupo: Grupo, pestana: Agrupacion) {
  return {
    clave: grupo.clave,
    nombre:
      pestana === "proveedor"
        ? proveedorPublico(grupo.nombre)
        : tituloPublico(grupo.nombre),
    n: grupo.n,
    dias: grupo.dias,
    ofertas: grupo.ofertas,
    monto: grupo.monto,
    ofertas_presentadas: grupo.ofertasPresentadas,
  };
}
