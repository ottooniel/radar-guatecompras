import type { Client } from "pg";
import { CATEGORIA_OTROS, prefijosCategoria } from "./categorias.js";

/**
 * Regla del cierre de ofertas, versión 1 (validada con el sondeo contra
 * versiones reales, ver README del ETL):
 *
 *   cierre = fecha de la primera versión publicada después de la última
 *            oferta recibida, si el proceso ya no está «Vigente».
 *
 * Al llegar la hora de cierre, Guatecompras pasa el proceso a «Evaluación» y
 * publica una versión nueva. El archivo mensual no trae el contenido de cada
 * versión, solo su fecha; por eso se ubica con las ofertas. Sin ofertas no se
 * deduce (queda NULL). `tenderPeriod.endDate` no se usa: en procesos cerrados
 * trae la fecha de adjudicación, no la de cierre.
 */
export const REGLA_CIERRE = "version_tras_ultima_oferta";

const ZONA = "America/Guatemala";

/**
 * Llena las columnas derivadas de `tenders` para los NOG dados: cierre de
 * ofertas, días abierta y en evaluación, conteo y rango de ofertas y rubro
 * aproximado. Usa las tablas `bids`, `tender_events`, `awards` e `items`, que
 * ya deben estar cargadas para esos NOG.
 */
export async function derivarProcesos(
  client: Client,
  nogs: readonly string[],
): Promise<void> {
  if (nogs.length === 0) {
    return;
  }
  const prefijos = prefijosCategoria();
  await client.query(
    `
      WITH lista AS (
        SELECT value::bigint AS nog FROM jsonb_array_elements_text($1::jsonb)
      ),
      ofertas AS (
        SELECT
          b.nog,
          count(DISTINCT coalesce(b.bid_id, b.id::text))::int AS n,
          min(b.amount_gtq) AS minimo,
          max(b.amount_gtq) AS maximo,
          max(b.bid_date) AS ultima
        FROM bids AS b
        JOIN lista USING (nog)
        GROUP BY b.nog
      ),
      cierres AS (
        SELECT
          o.nog,
          (
            SELECT min(e.release_date)
            FROM tender_events AS e
            WHERE e.nog = o.nog AND e.release_date > o.ultima
          ) AS cierre
        FROM ofertas AS o
      ),
      adjudicaciones AS (
        SELECT a.nog, min(a.award_date) AS fecha
        FROM awards AS a
        JOIN lista USING (nog)
        GROUP BY a.nog
      ),
      prefijos AS (
        SELECT * FROM jsonb_to_recordset($2::jsonb) AS p(prefijo text, categoria text)
      ),
      rubros_item AS (
        SELECT
          i.nog,
          coalesce(
            (
              SELECT p.categoria FROM prefijos AS p
              WHERE i.unspsc LIKE p.prefijo || '%'
              ORDER BY length(p.prefijo) DESC
              LIMIT 1
            ),
            $3
          ) AS categoria
        FROM items AS i
        JOIN lista USING (nog)
        WHERE i.unspsc ~ '^[0-9]{4,8}$'
      ),
      rubros AS (
        -- El rubro con más ítems; empate, el primero en orden alfabético.
        SELECT DISTINCT ON (nog) nog, categoria
        FROM (
          SELECT nog, categoria, count(*) AS n
          FROM rubros_item
          GROUP BY nog, categoria
        ) AS c
        ORDER BY nog, n DESC, categoria
      )
      UPDATE tenders AS t
      SET
        n_ofertas = coalesce(o.n, 0),
        oferta_min_gtq = o.minimo,
        oferta_max_gtq = o.maximo,
        cierre_ofertas = CASE WHEN t.status_detail <> 'Vigente' THEN c.cierre END,
        cierre_regla = CASE
          WHEN t.status_detail <> 'Vigente' AND c.cierre IS NOT NULL THEN $4
        END,
        fecha_adjudicacion = a.fecha,
        dias_abierta = CASE
          WHEN t.status_detail <> 'Vigente' AND c.cierre IS NOT NULL
            THEN (c.cierre AT TIME ZONE '${ZONA}')::date
               - (t.date_published AT TIME ZONE '${ZONA}')::date
        END,
        dias_evaluacion = CASE
          WHEN t.status_detail <> 'Vigente' AND c.cierre IS NOT NULL
               AND a.fecha IS NOT NULL AND a.fecha >= c.cierre
            THEN (a.fecha AT TIME ZONE '${ZONA}')::date
               - (c.cierre AT TIME ZONE '${ZONA}')::date
        END,
        categoria_aprox = r.categoria
      FROM lista AS l
      LEFT JOIN ofertas AS o ON o.nog = l.nog
      LEFT JOIN cierres AS c ON c.nog = l.nog
      LEFT JOIN adjudicaciones AS a ON a.nog = l.nog
      LEFT JOIN rubros AS r ON r.nog = l.nog
      WHERE t.nog = l.nog
    `,
    [
      JSON.stringify(nogs),
      JSON.stringify(prefijos),
      CATEGORIA_OTROS,
      REGLA_CIERRE,
    ],
  );
}

/**
 * Recalcula `plazos_habituales` con todos los procesos de la base. Guarda
 * todos los grupos con su n; la regla de «5 o más para dar mediana» se aplica
 * al mostrar (ver `estimacion` en packages/core).
 */
export async function recalcularPlazos(client: Client): Promise<number> {
  await client.query("DELETE FROM plazos_habituales");
  const resultado = await client.query(`
    INSERT INTO plazos_habituales (
      unit_gcuc, method_detail, metrica, n, mediana, p25, p75,
      minimo, maximo, desde, hasta
    )
    SELECT
      unit_gcuc, method_detail, metrica, count(*)::int,
      round(percentile_cont(0.5) WITHIN GROUP (ORDER BY dias)::numeric, 1),
      round(percentile_cont(0.25) WITHIN GROUP (ORDER BY dias)::numeric, 1),
      round(percentile_cont(0.75) WITHIN GROUP (ORDER BY dias)::numeric, 1),
      min(dias), max(dias), min(date_published), max(date_published)
    FROM (
      SELECT unit_gcuc, method_detail, 'abierta' AS metrica,
             dias_abierta AS dias, date_published
      FROM tenders
      WHERE dias_abierta IS NOT NULL AND dias_abierta >= 0
      UNION ALL
      SELECT unit_gcuc, method_detail, 'evaluacion',
             dias_evaluacion, date_published
      FROM tenders
      WHERE dias_evaluacion IS NOT NULL
    ) AS d
    WHERE unit_gcuc IS NOT NULL AND method_detail IS NOT NULL
    GROUP BY unit_gcuc, method_detail, metrica
  `);
  return resultado.rowCount ?? 0;
}
