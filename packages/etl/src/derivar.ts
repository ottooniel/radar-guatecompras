import {
  LIMITE_COMPRA_DIRECTA_GTQ,
  MINIMO_COMPRA_GTQ,
  MODALIDAD_COMPRA_DIRECTA,
  MODALIDADES_ABIERTAS,
  VENTANAS,
} from "@radar-guatecompras/core/modalidades";
import { codigoIgssSql } from "@radar-guatecompras/core/producto-igss";
import type { Client } from "pg";
import { CATEGORIA_OTROS, prefijosCategoria } from "./categorias.js";

/**
 * Regla del cierre de ofertas, versión 1:
 *
 *   cierre = fecha de la primera versión publicada después de la última
 *            oferta recibida, si el proceso ya no está «Vigente» y su
 *            modalidad es de concurso (ver MODALIDADES_ABIERTAS en core).
 *
 * Al llegar la hora de cierre, Guatecompras pasa el proceso a «Evaluación» y
 * publica una versión nueva. El archivo mensual no trae el contenido de cada
 * versión, solo su fecha; por eso se ubica con las ofertas. Sin ofertas no se
 * deduce (queda NULL). `tenderPeriod.endDate` (tender_end) no se usa aquí: es
 * el cierre publicado solo mientras el proceso está vigente (core/cierre.ts);
 * en los que cerraron antes de dic 2026 trae la fecha de adjudicación.
 *
 * Verificada el 29 nov 2026 con los archivos completos de sep y nov 2026
 * (`cli-verificar-cierre.ts`): el 94 % de los cierres deducidos cae entre el
 * minuto :00 y :02 o en :30 y :31, que es como Guatecompras programa el cierre,
 * y el NOG 32009046 da 25 sep 08:01 frente a las 08:00 de su ficha pública.
 */
export const REGLA_CIERRE = "version_tras_ultima_oferta";

const ZONA = "America/Guatemala";

/**
 * Llena las columnas derivadas de `tenders` para los NOG dados: cierre de
 * ofertas, días abierta y en evaluación, conteo y rango de ofertas, rubro
 * aproximado, código IGSS del título y adjudicación vigente con su monto. Solo
 * escribe las filas en las que algún valor cambia. Usa las tablas `bids`, `tender_events`, `awards` e `items`, que
 * ya deben estar cargadas y analizadas para esos NOG. Va dentro de una
 * transacción (tablas temporales ON COMMIT DROP).
 */
export async function derivarProcesos(
  client: Client,
  nogs: readonly string[],
): Promise<void> {
  if (nogs.length === 0) {
    return;
  }
  const prefijos = prefijosCategoria();
  // Tabla analizada y no jsonb_array_elements_text en la consulta: el
  // planificador le supone 100 filas a la función y arma nested loops que con
  // un mes completo (~30 mil NOG) son cuadráticos.
  await client.query("DROP TABLE IF EXISTS pg_temp.lista");
  await client.query(
    "CREATE TEMP TABLE lista (nog bigint PRIMARY KEY) ON COMMIT DROP",
  );
  await client.query(
    "INSERT INTO lista SELECT value::bigint FROM jsonb_array_elements_text($1::jsonb) ON CONFLICT (nog) DO NOTHING",
    [JSON.stringify(nogs)],
  );
  await client.query("ANALYZE lista");
  await client.query(
    `
      WITH ofertas AS (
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
        -- Agrupado y no subconsulta correlacionada: se calcula una sola vez por
        -- NOG aunque el planificador elija un nested loop arriba.
        SELECT o.nog, min(e.release_date) AS cierre
        FROM ofertas AS o
        LEFT JOIN tender_events AS e
          ON e.nog = o.nog AND e.release_date > o.ultima
        GROUP BY o.nog
      ),
      adjudicaciones AS (
        -- fecha: la primera publicada, también si luego se canceló. vigente y
        -- monto: sin las canceladas («Inhabilitado»), como en 0008.
        SELECT
          a.nog,
          min(a.award_date) AS fecha,
          bool_or(a.status_detail IS DISTINCT FROM 'Inhabilitado') AS vigente,
          sum(a.amount_gtq) FILTER (
            WHERE a.status_detail IS DISTINCT FROM 'Inhabilitado'
          ) AS monto
        FROM awards AS a
        JOIN lista USING (nog)
        GROUP BY a.nog
      ),
      prefijos AS (
        SELECT * FROM jsonb_to_recordset($1::jsonb) AS p(prefijo text, categoria text)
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
            $2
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
      , base AS (
        SELECT
          l.nog,
          c.cierre,
          t2.status_detail <> 'Vigente'
            AND t2.method_detail ILIKE ANY ($4::text[])
            AND c.cierre IS NOT NULL AS aplica
        FROM lista AS l
        JOIN tenders AS t2 ON t2.nog = l.nog
        LEFT JOIN cierres AS c ON c.nog = l.nog
      )
      , nuevos AS (
        SELECT
          l.nog,
          coalesce(o.n, 0) AS n_ofertas,
          o.minimo AS oferta_min_gtq,
          o.maximo AS oferta_max_gtq,
          CASE WHEN c.aplica THEN c.cierre END AS cierre_ofertas,
          CASE WHEN c.aplica THEN $3::text END AS cierre_regla,
          a.fecha AS fecha_adjudicacion,
          coalesce(a.vigente, false) AS adjudicado,
          a.monto AS monto_adjudicado_gtq,
          CASE
            WHEN c.aplica
              THEN (c.cierre AT TIME ZONE '${ZONA}')::date
                 - (t3.date_published AT TIME ZONE '${ZONA}')::date
          END AS dias_abierta,
          CASE
            WHEN c.aplica AND a.fecha IS NOT NULL AND a.fecha >= c.cierre
              THEN (a.fecha AT TIME ZONE '${ZONA}')::date
                 - (c.cierre AT TIME ZONE '${ZONA}')::date
          END AS dias_evaluacion,
          r.categoria AS categoria_aprox,
          CASE
            WHEN t3.title ILIKE '%igss%' THEN ${codigoIgssSql("t3.title")}
          END AS codigo_igss
        FROM lista AS l
        JOIN tenders AS t3 ON t3.nog = l.nog
        LEFT JOIN ofertas AS o ON o.nog = l.nog
        LEFT JOIN base AS c ON c.nog = l.nog
        LEFT JOIN adjudicaciones AS a ON a.nog = l.nog
        LEFT JOIN rubros AS r ON r.nog = l.nog
      )
      UPDATE tenders AS t
      SET (
        n_ofertas, oferta_min_gtq, oferta_max_gtq, cierre_ofertas,
        cierre_regla, fecha_adjudicacion, adjudicado, monto_adjudicado_gtq,
        dias_abierta, dias_evaluacion, categoria_aprox, codigo_igss
      ) = (
        n.n_ofertas, n.oferta_min_gtq, n.oferta_max_gtq, n.cierre_ofertas,
        n.cierre_regla, n.fecha_adjudicacion, n.adjudicado,
        n.monto_adjudicado_gtq, n.dias_abierta, n.dias_evaluacion,
        n.categoria_aprox, n.codigo_igss
      )
      FROM nuevos AS n
      WHERE t.nog = n.nog
        -- Sin cambios no se escribe: cada UPDATE deja una fila muerta.
        AND (
          t.n_ofertas, t.oferta_min_gtq, t.oferta_max_gtq, t.cierre_ofertas,
          t.cierre_regla, t.fecha_adjudicacion, t.adjudicado,
          t.monto_adjudicado_gtq, t.dias_abierta, t.dias_evaluacion,
          t.categoria_aprox, t.codigo_igss
        ) IS DISTINCT FROM (
          n.n_ofertas, n.oferta_min_gtq, n.oferta_max_gtq, n.cierre_ofertas,
          n.cierre_regla, n.fecha_adjudicacion, n.adjudicado,
          n.monto_adjudicado_gtq, n.dias_abierta, n.dias_evaluacion,
          n.categoria_aprox, n.codigo_igss
        )
    `,
    [
      JSON.stringify(prefijos),
      CATEGORIA_OTROS,
      REGLA_CIERRE,
      [...MODALIDADES_ABIERTAS],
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

/**
 * Recalcula `compras_cercanas` con todos los procesos de la base (los grupos
 * cruzan meses). Definición en packages/core/src/compras-cercanas.ts:
 *
 *   compra  = un proveedor vigente de un proceso adjudicado de compra directa
 *             con oferta electrónica, con la suma de sus adjudicaciones no
 *             canceladas en ese NOG (desde el mínimo y bajo el límite) y el
 *             día (en Guatemala)
 *             de su primera adjudicación;
 *   clave   = unidad + proveedor + código IGSS (NULL = sin código);
 *   grupo   = compras de una clave, por fecha, en cadena: cada una a no más
 *             de `ventana` días de la anterior («gaps and islands»);
 *   se guardan los grupos de 2 o más compras cuya suma pasa del límite.
 *
 * Va dentro de una transacción. Devuelve cuántas filas quedaron.
 */
export async function recalcularComprasCercanas(
  client: Client,
): Promise<number> {
  // TRUNCATE y no DELETE: con DELETE cada carga deja la tabla entera como
  // filas muertas y su espacio se duplica. Bloquea las lecturas de la tabla
  // hasta el COMMIT (unos segundos en la carga nocturna).
  await client.query("TRUNCATE compras_cercanas");
  const resultado = await client.query(
    `
      WITH compras AS (
        SELECT
          t.nog, a.supplier_id, t.unit_gcuc, t.buyer_nit, t.codigo_igss,
          t.department, t.categoria_aprox,
          (min(a.award_date) AT TIME ZONE '${ZONA}')::date AS fecha,
          sum(a.amount_gtq) AS monto
        FROM tenders AS t
        JOIN awards AS a ON a.nog = t.nog
        WHERE t.method_detail = $1
          AND t.adjudicado
          AND t.unit_gcuc IS NOT NULL
          AND a.status_detail IS DISTINCT FROM 'Inhabilitado'
          AND a.supplier_id IS NOT NULL
        GROUP BY t.nog, a.supplier_id
        HAVING sum(a.amount_gtq) >= $4
          AND sum(a.amount_gtq) < $2
          AND min(a.award_date) IS NOT NULL
      ),
      marcadas AS (
        SELECT
          c.*,
          v.ventana,
          CASE
            WHEN c.fecha - lag(c.fecha) OVER w <= v.ventana THEN 0 ELSE 1
          END AS nueva
        FROM compras AS c
        CROSS JOIN unnest($3::int[]) AS v(ventana)
        WINDOW w AS (
          PARTITION BY v.ventana, c.unit_gcuc, c.supplier_id, c.codigo_igss
          ORDER BY c.fecha, c.nog
        )
      ),
      islas AS (
        SELECT
          m.*,
          sum(m.nueva) OVER (
            PARTITION BY m.ventana, m.unit_gcuc, m.supplier_id, m.codigo_igss
            ORDER BY m.fecha, m.nog
          ) AS isla
        FROM marcadas AS m
      ),
      grupos AS (
        SELECT
          i.*,
          count(*) OVER g AS n,
          sum(i.monto) OVER g AS suma,
          min(i.fecha) OVER g AS inicio
        FROM islas AS i
        WINDOW g AS (
          PARTITION BY i.ventana, i.unit_gcuc, i.supplier_id, i.codigo_igss, i.isla
        )
      )
      INSERT INTO compras_cercanas (
        ventana, grupo, nog, supplier_id, unit_gcuc, buyer_nit, codigo_igss,
        department, categoria_aprox, fecha, monto
      )
      SELECT
        ventana,
        'U' || unit_gcuc
          || '-P' || regexp_replace(supplier_id, '^GT-NIT-', '')
          || '-C' || coalesce(codigo_igss, '0')
          || '-' || to_char(inicio, 'YYYYMMDD'),
        nog, supplier_id, unit_gcuc, buyer_nit, codigo_igss,
        department, categoria_aprox, fecha, monto
      FROM grupos
      WHERE n >= 2 AND suma > $2
    `,
    [
      MODALIDAD_COMPRA_DIRECTA,
      LIMITE_COMPRA_DIRECTA_GTQ,
      [...VENTANAS],
      MINIMO_COMPRA_GTQ,
    ],
  );
  return resultado.rowCount ?? 0;
}
