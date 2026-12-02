import type { Pool, QueryResultRow } from "pg";
import type { Parecidas, Plazo } from "./estimacion";
import { MODALIDADES_ABIERTAS } from "./modalidades";

export interface OpcionesAbiertas {
  /** Basta con que el proceso contenga una de las palabras. */
  q?: string | null;
  /** Sin distinguir mayúsculas ni tildes. Vacío = todo el país. */
  departamentos?: readonly string[];
  /** Fuera todo proceso que contenga alguna de estas palabras. */
  excluir?: string | null;
  soloNuevas?: boolean;
  /** Limita las filas a estos NOG (pestaña «Guardadas»). */
  nogs?: readonly string[];
  pagina: number;
  limit: number;
  /** Se inyecta para que «nueva» se pueda probar. */
  ahora: Date;
}

export interface CompraAbierta {
  nog: string;
  titulo: string | null;
  entidad: string | null;
  unidad: string | null;
  departamento: string | null;
  modalidad: string | null;
  productos: number;
  fechaPublicacion: string | null;
  nueva: boolean;
  /** Palabras de `q` que el proceso contiene, como las escribió la persona. */
  coincide: string[];
  plazo: Plazo | null;
  /** `null` si la compra no trae unidad o rubro: no hay con qué comparar. */
  parecidas: Parecidas | null;
}

export interface PaginaAbiertas {
  /** Todas las abiertas que cumplen la búsqueda, nuevas o no. */
  total: number;
  nuevas: number;
  /** Publicadas en las 24 horas anteriores a la ventana de «nueva». */
  nuevasDiaAnterior: number;
  /** `q` solo trae palabras comunes (de, la, para): no se pueden buscar. */
  consultaVacia: boolean;
  /** Meses cargados (etl_runs ok): el periodo que cubren las parecidas. */
  meses: number;
  compras: CompraAbierta[];
}

/**
 * Compra abierta: vigente, NOG (nunca NPG) y de modalidad con plazo de
 * ofertas. Nueva: publicada desde las 7:00 a. m. de Guatemala del día anterior
 * a `ahora`, la misma ventana del correo diario.
 *
 * $1 palabras, $2 palabras excluidas, $3 departamentos, $4 NOG, $5 modalidades,
 * $6 ahora.
 */
const BASE = `
WITH palabras AS MATERIALIZED (
  SELECT p.palabra, p.orden, plainto_tsquery('spanish', unaccent(p.palabra)) AS ts
  FROM unnest($1::text[]) WITH ORDINALITY AS p(palabra, orden)
),
excluidas AS MATERIALIZED (
  SELECT plainto_tsquery('spanish', unaccent(p)) AS ts
  FROM unnest($2::text[]) AS p
),
ventana AS MATERIALIZED (
  SELECT
    ((($6::timestamptz AT TIME ZONE 'America/Guatemala')::date - 1)
      + time '07:00') AT TIME ZONE 'America/Guatemala' AS inicio
),
abiertas AS (
  SELECT
    t.*,
    coalesce(
      t.date_published >= v.inicio AND t.date_published <= $6::timestamptz,
      false
    ) AS nueva,
    coalesce(
      t.date_published >= v.inicio - interval '1 day'
        AND t.date_published < v.inicio,
      false
    ) AS dia_anterior
  FROM tenders AS t
  CROSS JOIN ventana AS v
  WHERE t.status_detail = 'Vigente'
    AND t.tipo_numero = 'NOG'
    AND t.method_detail ILIKE ANY ($5::text[])
    AND (
      cardinality($1::text[]) = 0
      OR EXISTS (SELECT 1 FROM palabras AS p WHERE t.search @@ p.ts)
    )
    AND NOT EXISTS (SELECT 1 FROM excluidas AS e WHERE t.search @@ e.ts)
    AND (
      cardinality($3::text[]) = 0
      OR upper(unaccent(t.department)) IN (
        SELECT upper(unaccent(d)) FROM unnest($3::text[]) AS d
      )
    )
    AND ($4::bigint[] IS NULL OR t.nog = ANY ($4::bigint[]))
)
`;

const SQL_CONTEOS = `
${BASE}
SELECT
  count(*)::int AS total,
  count(*) FILTER (WHERE nueva)::int AS nuevas,
  count(*) FILTER (WHERE dia_anterior)::int AS dia_anterior,
  cardinality($1::text[]) > 0
    AND NOT EXISTS (SELECT 1 FROM palabras WHERE numnode(ts) > 0) AS vacia,
  (SELECT count(DISTINCT month)::int FROM etl_runs WHERE status = 'ok') AS meses
FROM abiertas
`;

/**
 * Parecidas: compras de la misma unidad y el mismo rubro (categoria_aprox) con
 * adjudicación vigente, sin contar la propia. Monto = suma adjudicada por NOG,
 * sin las adjudicaciones canceladas («Inhabilitado»).
 */
export const SQL_ABIERTAS = `
${BASE},
pagina AS (
  SELECT *
  FROM abiertas
  WHERE $7::boolean IS NOT TRUE OR nueva
  ORDER BY date_published DESC NULLS LAST, nog DESC
  LIMIT $8::int
  OFFSET $9::int
)
SELECT
  t.nog::text AS nog,
  t.title,
  t.buyer_name,
  t.unit_name,
  t.department,
  t.method_detail,
  t.date_published,
  t.nueva,
  (SELECT count(*)::int FROM items AS i WHERE i.nog = t.nog) AS productos,
  ARRAY(
    SELECT p.palabra FROM palabras AS p
    WHERE t.search @@ p.ts
    ORDER BY p.orden
  ) AS coincide,
  ph.n AS plazo_n,
  ph.mediana::float8 AS plazo_mediana,
  ph.p25::float8 AS plazo_p25,
  ph.p75::float8 AS plazo_p75,
  ph.minimo AS plazo_minimo,
  ph.maximo AS plazo_maximo,
  t.unit_gcuc IS NOT NULL AND t.categoria_aprox IS NOT NULL AS comparable,
  par.n AS par_n,
  par.mediana AS par_mediana,
  par.p25 AS par_p25,
  par.p75 AS par_p75,
  par.minimo AS par_minimo,
  par.maximo AS par_maximo
FROM pagina AS t
LEFT JOIN plazos_habituales AS ph
  ON ph.unit_gcuc = t.unit_gcuc
  AND ph.method_detail = t.method_detail
  AND ph.metrica = 'abierta'
CROSS JOIN LATERAL (
  SELECT
    count(*)::int AS n,
    round(percentile_cont(0.5) WITHIN GROUP (ORDER BY m.monto)::numeric, 2)::text AS mediana,
    round(percentile_cont(0.25) WITHIN GROUP (ORDER BY m.monto)::numeric, 2)::text AS p25,
    round(percentile_cont(0.75) WITHIN GROUP (ORDER BY m.monto)::numeric, 2)::text AS p75,
    min(m.monto)::text AS minimo,
    max(m.monto)::text AS maximo
  FROM (
    SELECT sum(a.amount_gtq) AS monto
    FROM tenders AS o
    JOIN awards AS a ON a.nog = o.nog
    WHERE o.unit_gcuc = t.unit_gcuc
      AND o.categoria_aprox = t.categoria_aprox
      AND o.nog <> t.nog
      AND a.status_detail IS DISTINCT FROM 'Inhabilitado'
    GROUP BY o.nog
    HAVING sum(a.amount_gtq) IS NOT NULL
  ) AS m
) AS par
ORDER BY t.date_published DESC NULLS LAST, t.nog DESC
`;

export async function buscarAbiertas(
  db: Pool,
  opciones: OpcionesAbiertas,
): Promise<PaginaAbiertas> {
  const filtro = [
    separarPalabras(opciones.q),
    separarPalabras(opciones.excluir),
    [...(opciones.departamentos ?? [])],
    opciones.nogs === undefined ? null : [...opciones.nogs],
    [...MODALIDADES_ABIERTAS],
    opciones.ahora.toISOString(),
  ];
  const [filas, conteos] = await Promise.all([
    db.query<FilaAbierta>(SQL_ABIERTAS, [
      ...filtro,
      opciones.soloNuevas === true,
      opciones.limit,
      (opciones.pagina - 1) * opciones.limit,
    ]),
    db.query<{
      total: number;
      nuevas: number;
      dia_anterior: number;
      vacia: boolean;
      meses: number;
    }>(SQL_CONTEOS, filtro),
  ]);
  const conteo = conteos.rows[0];
  if (conteo === undefined) {
    throw new Error("No se pudieron contar las compras abiertas");
  }
  return {
    total: conteo.total,
    nuevas: conteo.nuevas,
    nuevasDiaAnterior: conteo.dia_anterior,
    consultaVacia: conteo.vacia,
    meses: conteo.meses,
    compras: filas.rows.map(mapear),
  };
}

/** Separa por espacios y comas, sin repetir. */
export function separarPalabras(texto: string | null | undefined): string[] {
  const vistas = new Map<string, string>();
  for (const palabra of (texto ?? "").split(/[\s,]+/u)) {
    const clave = palabra.toLocaleLowerCase("es-GT");
    if (clave !== "" && !vistas.has(clave)) {
      vistas.set(clave, palabra);
    }
  }
  return [...vistas.values()];
}

function mapear(fila: FilaAbierta): CompraAbierta {
  return {
    nog: fila.nog,
    titulo: fila.title,
    entidad: fila.buyer_name,
    unidad: fila.unit_name,
    departamento: fila.department,
    modalidad: fila.method_detail,
    productos: fila.productos,
    fechaPublicacion: fila.date_published?.toISOString() ?? null,
    nueva: fila.nueva,
    coincide: fila.coincide,
    plazo:
      fila.plazo_n === null
        ? null
        : {
            n: fila.plazo_n,
            mediana: fila.plazo_mediana,
            p25: fila.plazo_p25,
            p75: fila.plazo_p75,
            minimo: fila.plazo_minimo,
            maximo: fila.plazo_maximo,
          },
    parecidas: fila.comparable
      ? {
          n: fila.par_n,
          mediana: fila.par_mediana,
          p25: fila.par_p25,
          p75: fila.par_p75,
          minimo: fila.par_minimo,
          maximo: fila.par_maximo,
        }
      : null,
  };
}

interface FilaAbierta extends QueryResultRow {
  nog: string;
  title: string | null;
  buyer_name: string | null;
  unit_name: string | null;
  department: string | null;
  method_detail: string | null;
  date_published: Date | null;
  nueva: boolean;
  productos: number;
  coincide: string[];
  /** Las columnas de plazo son null a la vez (LEFT JOIN). */
  plazo_n: number | null;
  plazo_mediana: number;
  plazo_p25: number;
  plazo_p75: number;
  plazo_minimo: number;
  plazo_maximo: number;
  comparable: boolean;
  par_n: number;
  par_mediana: string | null;
  par_p25: string | null;
  par_p75: string | null;
  par_minimo: string | null;
  par_maximo: string | null;
}
