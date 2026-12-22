import type { Pool, QueryResultRow } from "pg";
import { armarIndicadores, type ProporcionComprador } from "./indicadores";
import { CIERRE_PUBLICADO } from "./cierre";
import { ocultarEnTitulo } from "./datos-personales";
import { recortar } from "./formato";
import { esModalidadAbierta } from "./modalidades";
import type { BusquedaValida } from "./parametros";

export interface ResultadoBusqueda {
  nog: string;
  titulo: string | null;
  comprador: string | null;
  departamento: string | null;
  estado: string | null;
  modalidad: string | null;
  categoria: string | null;
  fechaPublicacion: string | null;
  montoAdjudicadoGtq: string | null;
}

export interface PaginaResultados {
  resultados: ResultadoBusqueda[];
  total: number;
  consultaVacia: boolean;
}

export interface OpcionesFiltro {
  departamentos: string[];
  estados: string[];
  modalidades: string[];
  categorias: string[];
}

export interface ItemFicha {
  id: string | null;
  descripcion: string | null;
  unspsc: string | null;
  cantidad: string | null;
  unidad: string | null;
}

export interface AdjudicacionFicha {
  id: string | null;
  proveedorId: string | null;
  proveedor: string | null;
  montoGtq: string | null;
  fecha: string | null;
  estado: string | null;
}

/**
 * Cierre de ofertas de los procesos que ya no están vigentes: lo deduce el ETL
 * (tenders.cierre_ofertas). El de los vigentes, si lo publican, va aparte en
 * `Ficha.cierrePublicado`: los tipos de aquí son `cierre_estado` en la API y el
 * MCP publicado los valida contra una lista fija.
 */
export type CierreOfertas =
  /** Ver `Ficha.cierrePublicado`; sin él, se consulta en Guatecompras. */
  | { tipo: "vigente" }
  | { tipo: "deducido"; fecha: string; regla: string }
  /** La modalidad no tiene plazo de ofertas. */
  | { tipo: "no_aplica" }
  /** Debería tener cierre, pero no se pudo deducir. */
  | { tipo: "sin_dato" };

export interface Ficha {
  nog: string;
  ocid: string;
  titulo: string | null;
  estado: string | null;
  modalidad: string | null;
  categoria: string | null;
  fechaPublicacion: string | null;
  cierre: CierreOfertas;
  /** Hasta cuándo se puede ofertar (CIERRE_PUBLICADO); solo en vigentes. */
  cierrePublicado: string | null;
  fechaAdjudicacion: string | null;
  diasAbierta: number | null;
  diasEvaluacion: number | null;
  nOfertas: number | null;
  ofertaMinGtq: string | null;
  ofertaMaxGtq: string | null;
  tipoNumero: string | null;
  categoriaAprox: string | null;
  comprador: {
    nit: string | null;
    nombre: string | null;
    unidadGcuc: string | null;
    unidadNombre: string | null;
    departamento: string | null;
  };
  oferentes: number | null;
  mesFuente: string;
  items: ItemFicha[];
  adjudicaciones: AdjudicacionFicha[];
  proporcion: ProporcionComprador | null;
  indicadores: ReturnType<typeof armarIndicadores>;
}

/**
 * Con texto, la categoría no excluye filas. El UNSPSC (y a veces `category`)
 * viene mal clasificado: pesa más `ts_rank` y la categoría solo desempata.
 * Sin texto, la categoría sí filtra.
 */
const DESDE_CONSULTA = `
WITH consulta AS (
  SELECT CASE
    WHEN $1::text IS NULL THEN NULL::tsquery
    ELSE websearch_to_tsquery('spanish', unaccent($1))
  END AS ts
)
`;

const FILTROS = `
FROM tenders AS t
CROSS JOIN consulta AS c
WHERE (
  $1::text IS NULL
  OR t.search @@ c.ts
)
AND ($2::text IS NULL OR t.department = $2)
AND ($3::text IS NULL OR t.status_detail = $3)
AND ($4::text IS NULL OR t.method_detail = $4)
AND (
  $5::text IS NULL
  OR $1::text IS NOT NULL
  OR t.category = $5
)
AND (
  $6::date IS NULL
  OR t.date_published >= ($6::date::timestamp AT TIME ZONE 'America/Guatemala')
)
AND (
  $7::date IS NULL
  OR t.date_published < (($7::date + 1)::timestamp AT TIME ZONE 'America/Guatemala')
)
AND (
  $8::boolean IS NOT TRUE
  OR EXISTS (SELECT 1 FROM awards AS aw WHERE aw.nog = t.nog)
)
`;

export const SQL_LISTADO = `
${DESDE_CONSULTA}
SELECT
  t.nog::text AS nog,
  t.title,
  t.buyer_name,
  t.department,
  t.status_detail,
  t.method_detail,
  t.category,
  t.date_published,
  (
    SELECT ROUND(SUM(a.amount_gtq), 2)::text
    FROM awards AS a
    WHERE a.nog = t.nog
  ) AS monto
${FILTROS}
ORDER BY
  CASE
    WHEN c.ts IS NULL THEN 0
    ELSE ts_rank(t.search, c.ts)
  END DESC,
  CASE
    WHEN $5::text IS NULL OR t.category = $5 THEN 0
    ELSE 1
  END ASC,
  t.date_published DESC NULLS LAST,
  t.nog DESC
LIMIT $9::int
OFFSET $10::int
`;

const SQL_CONTEO = `
${DESDE_CONSULTA}
SELECT
  count(*)::int AS total,
  (
    SELECT c0.ts IS NOT NULL AND btrim(c0.ts::text) = ''
    FROM consulta AS c0
  ) AS vacia
${FILTROS}
`;

export const SQL_FICHA = `
SELECT
  t.nog::text AS nog,
  t.ocid,
  t.title,
  t.status_detail,
  t.method_detail,
  t.category,
  t.date_published,
  t.cierre_ofertas,
  ${CIERRE_PUBLICADO} AS cierre_publicado,
  t.cierre_regla,
  t.fecha_adjudicacion,
  t.dias_abierta,
  t.dias_evaluacion,
  t.n_ofertas,
  t.oferta_min_gtq::text AS oferta_min_gtq,
  t.oferta_max_gtq::text AS oferta_max_gtq,
  t.tipo_numero,
  t.categoria_aprox,
  t.buyer_nit,
  t.buyer_name,
  t.unit_gcuc,
  t.unit_name,
  t.department,
  t.n_tenderers,
  t.source_month,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'item_id', i.item_id,
        'description', i.description,
        'unspsc', i.unspsc,
        'quantity', i.quantity::text,
        'unit_name', i.unit_name
      )
      ORDER BY i.id
    )
    FROM items AS i
    WHERE i.nog = t.nog
  ), '[]'::json) AS items,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'award_id', a.award_id,
        'supplier_id', a.supplier_id,
        'supplier_name', a.supplier_name,
        'amount_gtq', a.amount_gtq::text,
        'award_date', a.award_date,
        'status_detail', a.status_detail
      )
      ORDER BY a.award_date NULLS LAST, a.id
    )
    FROM awards AS a
    WHERE a.nog = t.nog
  ), '[]'::json) AS awards,
  CASE
    WHEN t.buyer_nit IS NULL THEN NULL
    ELSE (
      SELECT json_build_object(
        'total', count(*)::int,
        'directas', count(*) FILTER (
          WHERE b.method_detail ILIKE '%compra directa%'
        )::int
      )
      FROM tenders AS b
      WHERE b.buyer_nit = t.buyer_nit
    )
  END AS proporcion
FROM tenders AS t
WHERE t.nog = $1::bigint
`;

export async function buscarProcesos(
  db: Pool,
  busqueda: BusquedaValida,
): Promise<PaginaResultados> {
  const filtro = parametrosFiltro(busqueda);
  const offset = (busqueda.pagina - 1) * busqueda.limit;
  const [lista, conteo] = await Promise.all([
    db.query<FilaBusqueda>(SQL_LISTADO, [...filtro, busqueda.limit, offset]),
    db.query<{ total: number; vacia: boolean | null }>(SQL_CONTEO, filtro),
  ]);
  const fila = conteo.rows[0];
  if (fila === undefined) {
    throw new Error("No se pudo contar la búsqueda");
  }
  return {
    total: fila.total,
    consultaVacia: fila.vacia === true,
    resultados: lista.rows.map(mapearResultado),
  };
}

const CACHE_OPCIONES_MS = 10 * 60 * 1000;

let cacheOpciones: { en: number; opciones: OpcionesFiltro } | undefined;
let opcionesEnCurso: Promise<OpcionesFiltro> | undefined;

export function vaciarCacheOpciones(): void {
  cacheOpciones = undefined;
  opcionesEnCurso = undefined;
}

export async function listarOpciones(
  db: Pool,
  ahora = Date.now(),
): Promise<OpcionesFiltro> {
  if (
    cacheOpciones !== undefined &&
    ahora - cacheOpciones.en < CACHE_OPCIONES_MS
  ) {
    return cacheOpciones.opciones;
  }
  if (opcionesEnCurso !== undefined) {
    return opcionesEnCurso;
  }
  const trabajo = consultarOpciones(db).then((opciones) => {
    cacheOpciones = { en: ahora, opciones };
    return opciones;
  });
  opcionesEnCurso = trabajo;
  try {
    return await trabajo;
  } finally {
    if (opcionesEnCurso === trabajo) {
      opcionesEnCurso = undefined;
    }
  }
}

async function consultarOpciones(db: Pool): Promise<OpcionesFiltro> {
  const [departamentos, estados, modalidades, categorias] = await Promise.all([
    distintos(db, "department"),
    distintos(db, "status_detail"),
    distintos(db, "method_detail"),
    distintos(db, "category"),
  ]);
  return { departamentos, estados, modalidades, categorias };
}

export function mensajePalabrasVacias(q: string): string {
  return `“${recortar(q)}” son palabras comunes que no se pueden buscar. Escribe un producto o servicio, por ejemplo “escritorios”.`;
}

/**
 * ¿Está el NOG en Radar? Una búsqueda por llave: la página lo pregunta antes
 * de empezar a transmitir, para responder 404 aunque haya esqueleto de carga.
 */
export async function existeNog(db: Pool, nog: string): Promise<boolean> {
  const resultado = await db.query(
    "SELECT 1 FROM tenders WHERE nog = $1::bigint",
    [nog],
  );
  return resultado.rowCount !== 0;
}

export async function obtenerFicha(
  db: Pool,
  nog: string,
): Promise<Ficha | null> {
  const resultado = await db.query<FilaFicha>(SQL_FICHA, [nog]);
  const fila = resultado.rows[0];
  if (fila === undefined) {
    return null;
  }
  const adjudicaciones = leerAdjudicaciones(fila.awards);
  const proporcion = leerProporcion(fila.proporcion);
  return {
    nog: fila.nog,
    ocid: fila.ocid,
    titulo: ocultarEnTitulo(fila.title),
    estado: fila.status_detail,
    modalidad: fila.method_detail,
    categoria: fila.category,
    fechaPublicacion: instante(fila.date_published),
    cierre: cierreDe(fila),
    cierrePublicado: instante(fila.cierre_publicado),
    fechaAdjudicacion: instante(fila.fecha_adjudicacion),
    diasAbierta: fila.dias_abierta,
    diasEvaluacion: fila.dias_evaluacion,
    nOfertas: fila.n_ofertas,
    ofertaMinGtq: fila.oferta_min_gtq,
    ofertaMaxGtq: fila.oferta_max_gtq,
    tipoNumero: fila.tipo_numero,
    categoriaAprox: fila.categoria_aprox,
    comprador: {
      nit: fila.buyer_nit,
      nombre: fila.buyer_name,
      unidadGcuc: fila.unit_gcuc,
      unidadNombre: fila.unit_name,
      departamento: fila.department,
    },
    oferentes: fila.n_tenderers,
    mesFuente: fila.source_month,
    items: leerItems(fila.items),
    adjudicaciones,
    proporcion,
    indicadores: armarIndicadores({
      modalidad: fila.method_detail,
      proporcion,
      montosGtq: adjudicaciones.flatMap((adjudicacion) =>
        adjudicacion.montoGtq === null ? [] : [adjudicacion.montoGtq],
      ),
    }),
  };
}

export async function leerActualizacion(db: Pool): Promise<string | null> {
  const resultado = await db.query<{ finished_at: Date | string | null }>(`
    SELECT finished_at
    FROM etl_runs
    WHERE status = 'ok' AND finished_at IS NOT NULL
    ORDER BY finished_at DESC
    LIMIT 1
  `);
  return instante(resultado.rows[0]?.finished_at ?? null);
}

/** Meses con carga correcta (AAAA-MM), del más viejo al más reciente. */
export async function mesesCargados(db: Pool): Promise<string[]> {
  const { rows } = await db.query<{ month: string }>(
    "SELECT DISTINCT month FROM etl_runs WHERE status = 'ok' ORDER BY month",
  );
  return rows.map((fila) => fila.month);
}

export function resultadoAJson(resultado: ResultadoBusqueda) {
  return {
    nog: resultado.nog,
    titulo: resultado.titulo,
    comprador: resultado.comprador,
    departamento: resultado.departamento,
    estado: resultado.estado,
    modalidad: resultado.modalidad,
    categoria: resultado.categoria,
    fecha_publicacion: resultado.fechaPublicacion,
    monto_adjudicado_gtq: resultado.montoAdjudicadoGtq,
  };
}

export function busquedaAJson(
  pagina: PaginaResultados,
  busqueda: BusquedaValida,
  aviso?: string | null,
) {
  const cuerpo = {
    filtros: {
      q: busqueda.q,
      departamento: busqueda.departamento,
      estado: busqueda.estado,
      modalidad: busqueda.modalidad,
      categoria: busqueda.categoria,
      desde: busqueda.desde,
      hasta: busqueda.hasta,
      solo_adjudicacion: busqueda.soloAdjudicacion,
    },
    total: pagina.total,
    pagina: busqueda.pagina,
    limit: busqueda.limit,
    resultados: pagina.resultados.map(resultadoAJson),
  };
  if (aviso === undefined || aviso === null || aviso === "") {
    return cuerpo;
  }
  return { ...cuerpo, aviso };
}

export function fichaAJson(ficha: Ficha) {
  return {
    nog: ficha.nog,
    ocid: ficha.ocid,
    titulo: ficha.titulo,
    estado: ficha.estado,
    modalidad: ficha.modalidad,
    categoria: ficha.categoria,
    fecha_publicacion: ficha.fechaPublicacion,
    cierre_ofertas:
      ficha.cierre.tipo === "deducido" ? ficha.cierre.fecha : null,
    cierre_estado: ficha.cierre.tipo,
    fecha_adjudicacion: ficha.fechaAdjudicacion,
    dias_abierta: ficha.diasAbierta,
    dias_evaluacion: ficha.diasEvaluacion,
    n_ofertas: ficha.nOfertas,
    oferta_min_gtq: ficha.ofertaMinGtq,
    oferta_max_gtq: ficha.ofertaMaxGtq,
    tipo_numero: ficha.tipoNumero,
    categoria_aprox: ficha.categoriaAprox,
    comprador: {
      nit: ficha.comprador.nit,
      nombre: ficha.comprador.nombre,
      unidad_gcuc: ficha.comprador.unidadGcuc,
      unidad_nombre: ficha.comprador.unidadNombre,
      departamento: ficha.comprador.departamento,
    },
    oferentes: ficha.oferentes,
    mes_fuente: ficha.mesFuente,
    items: ficha.items.map((item) => ({
      id: item.id,
      descripcion: item.descripcion,
      unspsc: item.unspsc,
      cantidad: item.cantidad,
      unidad: item.unidad,
    })),
    adjudicaciones: ficha.adjudicaciones.map((adjudicacion) => ({
      id: adjudicacion.id,
      proveedor_id: adjudicacion.proveedorId,
      proveedor: adjudicacion.proveedor,
      monto_gtq: adjudicacion.montoGtq,
      fecha: adjudicacion.fecha,
      estado: adjudicacion.estado,
    })),
    indicadores: ficha.indicadores,
  };
}

function parametrosFiltro(busqueda: BusquedaValida): unknown[] {
  return [
    busqueda.q,
    busqueda.departamento,
    busqueda.estado,
    busqueda.modalidad,
    busqueda.categoria,
    busqueda.desde,
    busqueda.hasta,
    busqueda.soloAdjudicacion,
  ];
}

async function distintos(db: Pool, columna: ColumnaFiltro): Promise<string[]> {
  const resultado = await db.query<{ valor: string }>(sqlDistintos(columna));
  return resultado.rows.map((fila) => fila.valor);
}

/**
 * Valores distintos de una columna sin recorrer toda la tabla: salta de un
 * valor al siguiente por el índice de la columna (migración 0005). Con
 * `SELECT DISTINCT` cada lista leía la tabla completa, y en producción las
 * cuatro listas de la portada tardaban más que el tope de espera del pool.
 */
function sqlDistintos(columna: ColumnaFiltro): string {
  const col = identificadorDe(columna);
  return `WITH RECURSIVE valores AS (
      SELECT min(${col}) AS valor FROM tenders
      UNION ALL
      SELECT (SELECT min(t.${col}) FROM tenders AS t WHERE t.${col} > v.valor)
      FROM valores AS v
      WHERE v.valor IS NOT NULL
    )
    SELECT valor
    FROM valores
    WHERE valor IS NOT NULL AND btrim(valor) <> ''
    ORDER BY 1`;
}

function identificadorDe(columna: ColumnaFiltro): ColumnaFiltro {
  switch (columna) {
    case "department":
    case "status_detail":
    case "method_detail":
    case "category":
      return columna;
    default: {
      const agotado: never = columna;
      throw new Error(`Columna no contemplada: ${String(agotado)}`);
    }
  }
}

type ColumnaFiltro =
  "department" | "status_detail" | "method_detail" | "category";

function mapearResultado(fila: FilaBusqueda): ResultadoBusqueda {
  return {
    nog: fila.nog,
    titulo: ocultarEnTitulo(fila.title),
    comprador: fila.buyer_name,
    departamento: fila.department,
    estado: fila.status_detail,
    modalidad: fila.method_detail,
    categoria: fila.category,
    fechaPublicacion: instante(fila.date_published),
    montoAdjudicadoGtq: fila.monto,
  };
}

function cierreDe(fila: FilaFicha): CierreOfertas {
  // Vigente va primero: nunca tiene cierre deducido, sea cual sea su modalidad.
  if (fila.status_detail === "Vigente") {
    return { tipo: "vigente" };
  }
  const fecha = instante(fila.cierre_ofertas);
  if (fecha !== null && fila.cierre_regla !== null) {
    return { tipo: "deducido", fecha, regla: fila.cierre_regla };
  }
  // Sin modalidad publicada no se puede afirmar que no tenga plazo.
  const modalidad = fila.method_detail?.trim() ?? "";
  if (modalidad === "" || esModalidadAbierta(modalidad)) {
    return { tipo: "sin_dato" };
  }
  return { tipo: "no_aplica" };
}

function leerItems(valor: unknown): ItemFicha[] {
  return lista(valor).map((item) => ({
    id: texto(item.item_id),
    descripcion: ocultarEnTitulo(texto(item.description)),
    unspsc: texto(item.unspsc),
    cantidad: texto(item.quantity),
    unidad: texto(item.unit_name),
  }));
}

function leerAdjudicaciones(valor: unknown): AdjudicacionFicha[] {
  return lista(valor).map((item) => ({
    id: texto(item.award_id),
    proveedorId: texto(item.supplier_id),
    proveedor: texto(item.supplier_name),
    montoGtq: texto(item.amount_gtq),
    fecha: instante(item.award_date as Date | string | null | undefined),
    estado: texto(item.status_detail),
  }));
}

function leerProporcion(valor: unknown): ProporcionComprador | null {
  if (valor === null || valor === undefined) {
    return null;
  }
  if (typeof valor !== "object") {
    throw new Error("Proporción inválida");
  }
  const fila = valor as Record<string, unknown>;
  if (typeof fila.total !== "number" || typeof fila.directas !== "number") {
    throw new Error("Proporción inválida");
  }
  return { total: fila.total, directas: fila.directas };
}

function lista(valor: unknown): Record<string, unknown>[] {
  if (!Array.isArray(valor)) {
    throw new Error("La ficha no devolvió una lista");
  }
  return valor.map((item) => {
    if (typeof item !== "object" || item === null) {
      throw new Error("Elemento de ficha inválido");
    }
    return item as Record<string, unknown>;
  });
}

function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) {
    return null;
  }
  if (typeof valor === "string") {
    return valor;
  }
  if (typeof valor === "number" || typeof valor === "boolean") {
    return String(valor);
  }
  throw new Error("Valor de ficha no esperado");
}

function instante(valor: Date | string | null | undefined): string | null {
  if (valor === null || valor === undefined) {
    return null;
  }
  if (valor instanceof Date) {
    return valor.toISOString();
  }
  if (typeof valor === "string") {
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) {
      return null;
    }
    return fecha.toISOString();
  }
  return null;
}

interface FilaBusqueda extends QueryResultRow {
  nog: string;
  title: string | null;
  buyer_name: string | null;
  department: string | null;
  status_detail: string | null;
  method_detail: string | null;
  category: string | null;
  date_published: Date | string | null;
  monto: string | null;
}

interface FilaFicha extends QueryResultRow {
  nog: string;
  ocid: string;
  title: string | null;
  status_detail: string | null;
  method_detail: string | null;
  category: string | null;
  date_published: Date | string | null;
  cierre_ofertas: Date | string | null;
  cierre_publicado: Date | string | null;
  cierre_regla: string | null;
  fecha_adjudicacion: Date | string | null;
  dias_abierta: number | null;
  dias_evaluacion: number | null;
  n_ofertas: number | null;
  oferta_min_gtq: string | null;
  oferta_max_gtq: string | null;
  tipo_numero: string | null;
  categoria_aprox: string | null;
  buyer_nit: string | null;
  buyer_name: string | null;
  unit_gcuc: string | null;
  unit_name: string | null;
  department: string | null;
  n_tenderers: number | null;
  source_month: string;
  items: unknown;
  awards: unknown;
  proporcion: unknown;
}
