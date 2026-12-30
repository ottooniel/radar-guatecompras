import type { Pool } from "pg";
import { z } from "zod";
import { ocultarEnTitulo } from "./datos-personales";
import {
  celdasAdjudicacion,
  COLUMNAS_CSV_ADJUDICACION,
  encabezadoCsv,
  GRUPOS_POR_PAGINA,
  lineasCsv,
  LOTE_CSV,
  MAX_PAGINA,
  sqlGruposCsv,
  MAX_FILAS_CSV,
  valores,
  type FilaCsvAdjudicacion,
  type FiltrosAnalisis,
  type MetaCsv,
  type Ventana,
} from "./analisis";
import { UMBRAL_MIN_GTQ } from "./formato";
import {
  LIMITE_COMPRA_DIRECTA_GTQ,
  MINIMO_COMPRA_GTQ,
  MODALIDAD_COMPRA_DIRECTA,
} from "./modalidades";

export { VENTANAS, type Ventana } from "./analisis";

/**
 * Compras cercanas: compras directas de una misma unidad al mismo proveedor
 * (y del mismo producto, si el título trae código IGSS), cada una por debajo
 * del límite de compra directa, que juntas lo pasan en pocos días. Es el
 * patrón que los analistas buscan a mano con tablas dinámicas. Es un
 * indicador, no una acusación: puede haber razones legales (pedidos de
 * distintos servicios, emergencias, contratos abiertos).
 *
 * La carga (packages/etl/src/derivar.ts, recalcularComprasCercanas) arma los
 * grupos y los guarda en `compras_cercanas` (0011); aquí solo se consultan.
 */

// En modalidades.ts, sin imports, para que el ETL los lea sin arrastrar zod.
export { LIMITE_COMPRA_DIRECTA_GTQ, MINIMO_COMPRA_GTQ } from "./modalidades";

/** Grupos que se pueden ver en la pestaña y la API (10 por página, 50 páginas). */
export const MAX_GRUPOS_CERCANOS = GRUPOS_POR_PAGINA * MAX_PAGINA;

/**
 * Si no se pueden ver todos los grupos: «Mostrando 500 de N grupos,
 * ordenados por suma. El CSV los trae todos.». Con más compras de las que
 * caben en el CSV, dice hasta dónde llega. null si se ven todos. Quien pueda
 * mostrar 500 grupos pasa `compras`; la página no llega (50 por vista) y
 * avisa del corte aparte.
 */
export function avisoTopeCercanas(
  total: number,
  mostrados: number,
  compras = 0,
): string | null {
  if (total <= mostrados || mostrados < MAX_GRUPOS_CERCANOS) {
    return null;
  }
  const csv =
    compras > MAX_FILAS_CSV
      ? `El CSV trae las primeras ${MAX_FILAS_CSV.toLocaleString("en-US")} compras de ${compras.toLocaleString("en-US")}. Agrega filtros para bajar el resto.`
      : "El CSV los trae todos.";
  return `Mostrando ${mostrados.toLocaleString("en-US")} de ${total.toLocaleString("en-US")} grupos, ordenados por suma. ${csv}`;
}

/** NOG de cada grupo que se listan en la página; el resto, en el CSV. */
export const NOGS_POR_GRUPO = 20;

/** Una compra del grupo: un proveedor en un NOG. */
export interface CompraCercana {
  nog: string;
  tipoNumero: string | null;
  /** Suma exacta de sus adjudicaciones vigentes en el NOG. */
  montoGtq: string;
  /** Día de la adjudicación, AAAA-MM-DD, en Guatemala. */
  fecha: string;
  titulo: string | null;
}

export interface GrupoCercano {
  /**
   * U{unit_gcuc}-P{NIT}-C{código IGSS o 0}-{AAAAMMDD}: estable mientras no
   * cambie la primera compra del grupo.
   */
  id: string;
  ventana: Ventana;
  unidad: { gcuc: string; nombre: string | null };
  entidad: { nit: string | null; nombre: string | null };
  /** `nit` sin el prefijo GT-NIT-; nombre de su adjudicación más reciente. */
  proveedor: { id: string; nit: string; nombre: string | null };
  /** null: «sin código de producto». */
  codigoIgss: string | null;
  n: number;
  sumaGtq: string;
  /** AAAA-MM-DD. */
  desde: string;
  hasta: string;
  /** Si minimoGtq === maximoGtq, todas valen lo mismo. */
  minimoGtq: string;
  maximoGtq: string;
  medianaGtq: string;
  /** Compras entre Q85,000 y el límite. */
  cerca: number;
  /** Las primeras NOGS_POR_GRUPO, por fecha. */
  compras: CompraCercana[];
}

/**
 * Grupos con al menos una compra que cumple los filtros ($1 a $10 de
 * valores(), $11 ventana, $12 la modalidad de compra directa). Entidad,
 * unidad, proveedor y código son del grupo entero; periodo (por fecha de
 * adjudicación), rubro, departamento y q, de alguna de sus compras.
 */
const COINCIDEN = `
SELECT DISTINCT c.ventana, c.grupo
FROM compras_cercanas AS c
WHERE c.ventana = $11::int
  AND ($2::text IS NULL OR c.buyer_nit = $2::text)
  AND ($3::text IS NULL OR c.unit_gcuc = $3::text)
  AND ($4::text IS NULL OR $4::text = $12::text)
  AND ($5::text IS NULL OR c.categoria_aprox = $5::text)
  AND ($6::text IS NULL OR c.department = $6::text)
  AND ($7::text IS NULL OR c.supplier_id = $7::text)
  AND ($8::text IS NULL OR c.codigo_igss = $8::text)
  AND ($9::text IS NULL OR c.fecha >= ($9::text || '-01')::date)
  AND ($10::text IS NULL
    OR c.fecha < ($10::text || '-01')::date + interval '1 month')
  AND ($1::text IS NULL OR EXISTS (
    SELECT 1 FROM tenders AS t
    WHERE t.nog = c.nog
      AND t.search @@ websearch_to_tsquery('spanish', unaccent($1::text))
  ))`;

/**
 * Datos de los grupos de `m` (ventana, grupo), los de mayor suma primero.
 * `limite` es un parámetro ($n) o null para todos.
 */
function sqlGrupos(m: string, limite: string | null): string {
  return `
WITH m AS MATERIALIZED (${m}),
g AS (
  SELECT
    c.ventana,
    c.grupo,
    min(c.unit_gcuc) AS unidad,
    min(c.buyer_nit) AS entidad,
    min(c.supplier_id) AS proveedor,
    min(c.codigo_igss) AS codigo,
    count(*)::int AS n,
    sum(c.monto) AS suma,
    min(c.fecha) AS desde,
    max(c.fecha) AS hasta,
    min(c.monto) AS minimo,
    max(c.monto) AS maximo,
    round(percentile_cont(0.5) WITHIN GROUP (ORDER BY c.monto)::numeric, 2)
      AS mediana,
    count(*) FILTER (WHERE c.monto >= ${UMBRAL_MIN_GTQ})::int AS cerca,
    min(c.nog) AS un_nog
  FROM m
  JOIN compras_cercanas AS c ON c.ventana = m.ventana AND c.grupo = m.grupo
  GROUP BY c.ventana, c.grupo
),
p AS (
  SELECT * FROM g ORDER BY suma DESC, grupo
  ${limite === null ? "" : `LIMIT ${limite}`}
)
SELECT
  (SELECT count(*)::int FROM g) AS total,
  (SELECT coalesce(sum(n), 0)::int FROM g) AS compras,
  coalesce((
    SELECT json_agg(r ORDER BY r.orden_suma DESC, r.id)
    FROM (
      SELECT
        p.suma AS orden_suma,
        p.grupo AS id,
        p.ventana,
        p.unidad AS "unidadGcuc",
        t.unit_name AS "unidadNombre",
        p.entidad AS "entidadNit",
        t.buyer_name AS "entidadNombre",
        p.proveedor AS "proveedorId",
        (
          SELECT a.supplier_name
          FROM compras_cercanas AS c2
          JOIN awards AS a ON a.nog = c2.nog AND a.supplier_id = c2.supplier_id
          WHERE c2.ventana = p.ventana AND c2.grupo = p.grupo
            AND a.supplier_name IS NOT NULL
            AND a.status_detail IS DISTINCT FROM 'Inhabilitado'
          ORDER BY a.award_date DESC NULLS LAST, a.id DESC
          LIMIT 1
        ) AS "proveedorNombre",
        p.codigo AS "codigoIgss",
        p.n,
        p.suma::text AS "sumaGtq",
        p.desde::text AS desde,
        p.hasta::text AS hasta,
        p.minimo::text AS "minimoGtq",
        p.maximo::text AS "maximoGtq",
        p.mediana::text AS "medianaGtq",
        p.cerca,
        (
          SELECT json_agg(x ORDER BY x.fecha, x.nog)
          FROM (
            SELECT
              c3.nog::text AS nog,
              t3.tipo_numero AS "tipoNumero",
              c3.monto::text AS "montoGtq",
              c3.fecha::text AS fecha,
              t3.title AS titulo
            FROM compras_cercanas AS c3
            JOIN tenders AS t3 ON t3.nog = c3.nog
            WHERE c3.ventana = p.ventana AND c3.grupo = p.grupo
            ORDER BY c3.fecha, c3.nog
            LIMIT ${NOGS_POR_GRUPO}
          ) AS x
        ) AS compras
      FROM p
      JOIN tenders AS t ON t.nog = p.un_nog
    ) AS r
  ), '[]'::json) AS grupos`;
}

export const SQL_GRUPOS_CERCANOS = sqlGrupos(COINCIDEN, "$13::int");

export const SQL_CONTAR_CERCANOS = `
SELECT count(*)::int AS n FROM (${COINCIDEN}) AS m`;

export const SQL_GRUPOS_DE_NOG = sqlGrupos(
  `SELECT ventana, grupo FROM compras_cercanas WHERE nog = $1::bigint`,
  null,
);

interface FilaGrupo extends Omit<
  GrupoCercano,
  "unidad" | "entidad" | "proveedor"
> {
  unidadGcuc: string;
  unidadNombre: string | null;
  entidadNit: string | null;
  entidadNombre: string | null;
  proveedorId: string;
  proveedorNombre: string | null;
}

function aGrupo(f: FilaGrupo): GrupoCercano {
  return {
    id: f.id,
    ventana: f.ventana,
    unidad: { gcuc: f.unidadGcuc, nombre: f.unidadNombre },
    entidad: { nit: f.entidadNit, nombre: f.entidadNombre },
    proveedor: {
      id: f.proveedorId,
      nit: f.proveedorId.replace(/^GT-NIT-/, ""),
      nombre: f.proveedorNombre,
    },
    codigoIgss: f.codigoIgss,
    n: f.n,
    sumaGtq: f.sumaGtq,
    desde: f.desde,
    hasta: f.hasta,
    minimoGtq: f.minimoGtq,
    maximoGtq: f.maximoGtq,
    medianaGtq: f.medianaGtq,
    cerca: f.cerca,
    compras: f.compras.map((c) => ({
      ...c,
      titulo: ocultarEnTitulo(c.titulo),
    })),
  };
}

function parametros(filtros: FiltrosAnalisis, ventana: Ventana): unknown[] {
  return [...valores(filtros), ventana, MODALIDAD_COMPRA_DIRECTA];
}

/**
 * Los `limite` grupos de mayor suma con los filtros de Explorar (sin el
 * tramo de días, que no aplica), cuántos hay y cuántas compras suman: las filas
 * del CSV sin el tope. `limite` sale de la página, como en las tablas agrupadas.
 */
export async function gruposCercanos(
  db: Pool,
  filtros: FiltrosAnalisis,
  ventana: Ventana,
  limite: number,
): Promise<{ total: number; compras: number; grupos: GrupoCercano[] }> {
  const { rows } = await db.query<{
    total: number;
    compras: number;
    grupos: FilaGrupo[];
  }>(SQL_GRUPOS_CERCANOS, [...parametros(filtros, ventana), limite]);
  const fila = rows[0];
  return {
    total: fila?.total ?? 0,
    compras: fila?.compras ?? 0,
    grupos: (fila?.grupos ?? []).map(aGrupo),
  };
}

/** Cuántos grupos hay con los filtros: el conteo de la pestaña. */
export async function contarGruposCercanos(
  db: Pool,
  filtros: FiltrosAnalisis,
  ventana: Ventana,
): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    SQL_CONTAR_CERCANOS,
    parametros(filtros, ventana),
  );
  return rows[0]?.n ?? 0;
}

/**
 * Los grupos en que cae el NOG (de las dos ventanas; el de mismo día
 * primero). Vacío si no cae en ninguno o si el NOG no es un número.
 */
export async function gruposDeNog(
  db: Pool,
  nog: string,
): Promise<GrupoCercano[]> {
  if (!/^\d{1,18}$/.test(nog)) {
    return [];
  }
  const { rows } = await db.query<{ grupos: FilaGrupo[] }>(SQL_GRUPOS_DE_NOG, [
    nog,
  ]);
  return (rows[0]?.grupos ?? [])
    .map(aGrupo)
    .sort((a, b) => a.ventana - b.ventana);
}

/**
 * Los grupos que muestra la ficha: uno por proveedor del NOG (un NOG con dos
 * proveedores puede estar en dos grupos), el de mismo día si lo hay y si no
 * el de 7 días. `grupos` viene de gruposDeNog.
 */
export function gruposParaFicha(grupos: GrupoCercano[]): GrupoCercano[] {
  const porProveedor = new Map<string, GrupoCercano>();
  for (const g of grupos.toSorted((a, b) => a.ventana - b.ventana)) {
    if (!porProveedor.has(g.proveedor.id)) {
      porProveedor.set(g.proveedor.id, g);
    }
  }
  return [...porProveedor.values()];
}

/** ¿Existe el grupo en esa ventana? Para responder 404 y no un CSV vacío. */
export async function existeGrupo(
  db: Pool,
  grupo: string,
  ventana: Ventana,
): Promise<boolean> {
  const { rowCount } = await db.query(
    "SELECT 1 FROM compras_cercanas WHERE ventana = $1 AND grupo = $2 LIMIT 1",
    [ventana, grupo],
  );
  return (rowCount ?? 0) > 0;
}

// ─── CSV ────────────────────────────────────────────────────────────────────

const esquemaGrupo = z
  .string()
  .max(120, "Revisa el grupo")
  .regex(
    /^U[0-9A-Za-z-]+-P[0-9A-Za-z-]+-C\d+-\d{8}$/,
    "Revisa el grupo: va como U52-154-P735442-C10578-20261118",
  )
  .nullable();

/** ?grupo= del CSV por grupo: uno solo, o ninguno para todos. */
export function leerGrupo(
  search: URLSearchParams,
): { ok: true; grupo: string | null } | { ok: false; error: string } {
  if (search.getAll("grupo").length > 1) {
    return { ok: false, error: "El enlace trae dos veces el grupo" };
  }
  const parsed = esquemaGrupo.safeParse(search.get("grupo")?.trim() || null);
  return parsed.success
    ? { ok: true, grupo: parsed.data }
    : {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Revisa el grupo",
      };
}

export const COLUMNAS_CSV_GRUPO = [
  "Grupo de compras cercanas",
  "Suma del grupo (GTQ)",
  ...COLUMNAS_CSV_ADJUDICACION,
] as const;

/** Compras de los grupos, en orden, hasta $14 filas; $13 un solo grupo. */
export const SQL_CSV_GRUPOS_ORDEN = `
WITH m AS MATERIALIZED (${COINCIDEN}),
c AS (
  SELECT c.grupo, c.nog, c.supplier_id, c.fecha,
    sum(c.monto) OVER (PARTITION BY c.grupo) AS suma
  FROM m
  JOIN compras_cercanas AS c ON c.ventana = m.ventana AND c.grupo = m.grupo
  WHERE $13::text IS NULL OR c.grupo = $13::text
)
SELECT
  (SELECT count(DISTINCT grupo) FROM c)::int AS grupos,
  count(*) OVER ()::int AS total,
  grupo, nog::text AS nog, supplier_id AS proveedor, suma::text AS "sumaTexto"
FROM c
-- c.suma es numeric: con el alias de texto, Q255,000 quedaba antes que
-- Q2,280,600.
ORDER BY c.suma DESC, grupo, fecha, nog
LIMIT $14::int`;

/**
 * Columnas del CSV por adjudicación de cada (NOG, proveedor) del lote, en
 * el orden de $1 y $2.
 */
export const SQL_CSV_GRUPOS_LOTE = `
WITH p AS (
  SELECT u.nog, u.proveedor, u.i
  FROM unnest($1::bigint[], $2::text[]) WITH ORDINALITY AS u(nog, proveedor, i)
)
SELECT
  t.nog::text AS nog,
  t.tipo_numero AS "tipoNumero",
  t.title AS titulo,
  t.unit_name AS unidad,
  t.buyer_name AS entidad,
  t.department AS departamento,
  t.method_detail AS modalidad,
  t.codigo_igss AS "codigoIgss",
  t.date_published AS publicado,
  s.fecha AS adjudicacion,
  p.proveedor AS "proveedorId",
  s.nombre AS proveedor,
  s.monto::text AS "montoGtq",
  ${sqlGruposCsv("p.nog", 0, "p.proveedor")} AS "grupoMismoDia",
  ${sqlGruposCsv("p.nog", 7, "p.proveedor")} AS "grupo7Dias"
FROM p
CROSS JOIN LATERAL (
  SELECT * FROM tenders AS x WHERE x.nog = p.nog LIMIT 1
) AS t
CROSS JOIN LATERAL (
  SELECT
    (array_agg(a.supplier_name ORDER BY a.award_date DESC NULLS LAST, a.id DESC)
      FILTER (WHERE a.supplier_name IS NOT NULL))[1] AS nombre,
    min(a.award_date) AS fecha,
    sum(a.amount_gtq) AS monto
  FROM awards AS a
  WHERE a.nog = p.nog AND a.supplier_id = p.proveedor
    AND a.status_detail IS DISTINCT FROM 'Inhabilitado'
) AS s
ORDER BY p.i`;

/**
 * CSV de «Compras cercanas» (?por=grupo): una fila por compra, con el
 * identificador y la suma del grupo y las columnas del CSV por adjudicación.
 * Grupos de mayor suma primero; hasta MAX_FILAS_CSV compras. Por partes,
 * como csvAnalisis.
 */
export async function* csvComprasCercanas(
  db: Pool,
  filtros: FiltrosAnalisis,
  grupo: string | null,
  meta: Pick<MetaCsv, "corte" | "filtros">,
  { limite = MAX_FILAS_CSV, lote = LOTE_CSV } = {},
): AsyncGenerator<string> {
  const { rows } = await db.query<{
    grupos: number;
    total: number;
    grupo: string;
    nog: string;
    proveedor: string;
    sumaTexto: string;
  }>(SQL_CSV_GRUPOS_ORDEN, [
    ...parametros(filtros, filtros.ventana),
    grupo,
    limite,
  ]);
  const total = rows[0]?.total ?? 0;
  const nota = ` Compras cercanas (${filtros.ventana === 0 ? "mismo día" : "hasta 7 días entre una y otra"}): compras directas con oferta electrónica de la misma unidad al mismo proveedor (y del mismo producto si hay código IGSS), cada una desde Q${MINIMO_COMPRA_GTQ.toLocaleString("en-US")} y por debajo de Q${LIMITE_COMPRA_DIRECTA_GTQ.toLocaleString("en-US")}, que juntas pasan de Q${LIMITE_COMPRA_DIRECTA_GTQ.toLocaleString("en-US")}. Es un indicador, no una acusación. ${rows[0]?.grupos ?? 0} grupos, ${total} compras.`;
  yield encabezadoCsv(
    COLUMNAS_CSV_GRUPO,
    // Aquí el tope cuenta compras, no procesos.
    { ...meta, total, procesos: rows.length },
    nota,
    "compras",
  );
  for (let i = 0; i < rows.length; i += lote) {
    const parte = rows.slice(i, i + lote);
    const { rows: filas } = await db.query<
      Omit<FilaCsvAdjudicacion, "publicado" | "adjudicacion"> & {
        publicado: Date | null;
        adjudicacion: Date | null;
      }
    >(SQL_CSV_GRUPOS_LOTE, [
      parte.map((r) => r.nog),
      parte.map((r) => r.proveedor),
    ]);
    yield lineasCsv(
      filas.map((f, j) => [
        parte[j]?.grupo ?? null,
        parte[j]?.sumaTexto ?? null,
        ...celdasAdjudicacion({
          ...f,
          publicado: f.publicado?.toISOString() ?? null,
          adjudicacion: f.adjudicacion?.toISOString() ?? null,
        }),
      ]),
    );
  }
}
