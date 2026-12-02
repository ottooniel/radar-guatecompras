import type { Pool } from "pg";
import { obtenerFicha, type AdjudicacionFicha, type Ficha } from "./consultas";
import { MINIMO_PARA_MEDIANA } from "./estimacion";
import { sumarMontos } from "./formato";
import { MESES_CARGADOS } from "./oportunidades";
import {
  codigoIgss,
  codigoIgssSql,
  solicitudIgss,
  type SolicitudIgss,
} from "./producto-igss";

export type ResultadoOferta = "Adjudicada" | "No adjudicada" | "Sin adjudicar";

export interface OfertaProceso {
  /** Puesto por precio entre las ofertas en quetzales; null si no hay monto. */
  posicion: number | null;
  /** Un consorcio trae varios oferentes en la misma oferta. */
  oferentes: string[];
  /** Monto exacto, con centavos. null si no viene o viene en otra moneda. */
  montoGtq: string | null;
  moneda: string;
  resultado: ResultadoOferta;
}

export interface ProcesosParecidos {
  /** Misma entidad, modalidad y rubro, adjudicados, sin contar el propio. */
  n: number;
  /** Solo con MINIMO_PARA_MEDIANA o más procesos que publican el dato. */
  medianaDiasEvaluacion: number | null;
  medianaOfertas: number | null;
  grupo: { entidad: string | null; modalidad: string; rubro: string };
}

export interface MismoProducto {
  nog: string;
  unidad: string | null;
  ofertas: number | null;
  /** Suma adjudicada exacta, con centavos. */
  montoGtq: string;
}

export interface ProcesoAnalisis {
  ficha: Ficha;
  codigoIgss: string | null;
  solicitud: SolicitudIgss | null;
  /** Sin las canceladas («Inhabilitado»). */
  adjudicaciones: AdjudicacionFicha[];
  /** Más de una adjudicación vigente: la posición por precio no aplica. */
  lotes: boolean;
  montoAdjudicadoGtq: string | null;
  /** Por precio, de la más baja a la más alta; las sin monto al final. */
  ofertas: OfertaProceso[];
  /** null si el proceso no trae entidad, modalidad o rubro. */
  parecidos: ProcesosParecidos | null;
  /** null si el título no trae código IGSS. */
  /**
   * null si el título no trae código IGSS. `lista` trae hasta
   * MAX_MISMO_PRODUCTO, la adjudicada más reciente primero; `total`, todas.
   */
  mismoProducto: { total: number; lista: MismoProducto[] } | null;
  /** Meses cargados: el periodo de parecidos y mismo producto. */
  meses: number;
}

const VIGENTE = `status_detail IS DISTINCT FROM 'Inhabilitado'`;

/** Una fila por oferta (bid_id): un consorcio llega en varias filas. */
const SQL_OFERTAS = `
WITH ganadores AS (
  SELECT supplier_id FROM awards
  WHERE nog = $1::bigint AND ${VIGENTE} AND supplier_id IS NOT NULL
),
o AS (
  SELECT
    coalesce(b.bid_id, b.id::text) AS clave,
    max(b.amount_gtq) AS monto,
    coalesce(max(b.currency), 'GTQ') AS moneda,
    min(b.bid_date) AS fecha,
    coalesce(
      array_agg(DISTINCT b.tenderer_name) FILTER (WHERE b.tenderer_name IS NOT NULL),
      '{}'
    ) AS oferentes,
    coalesce(bool_or(b.tenderer_id IN (SELECT supplier_id FROM ganadores)), false)
      AS adjudicada
  FROM bids AS b
  WHERE b.nog = $1::bigint
  GROUP BY 1
)
SELECT
  CASE WHEN monto IS NOT NULL
    THEN rank() OVER (PARTITION BY monto IS NULL ORDER BY monto)::int
  END AS posicion,
  oferentes,
  monto::text AS monto,
  moneda,
  adjudicada
FROM o
ORDER BY o.monto NULLS LAST, fecha, clave
`;

const mediana = (
  col: string,
) => `CASE WHEN count(${col}) >= ${MINIMO_PARA_MEDIANA}
    THEN percentile_cont(0.5) WITHIN GROUP (ORDER BY ${col})::float8 END`;

const SQL_PARECIDOS = `
WITH t AS (SELECT * FROM tenders WHERE nog = $1::bigint),
par AS (
  -- 0 ofertas en un proceso adjudicado no es un dato: es que no se publicó.
  SELECT o.dias_evaluacion, nullif(o.n_ofertas, 0) AS n_ofertas
  FROM t
  JOIN tenders AS o
    ON o.buyer_nit = t.buyer_nit
    AND o.method_detail = t.method_detail
    AND o.categoria_aprox = t.categoria_aprox
    AND o.nog <> t.nog
  WHERE EXISTS (SELECT 1 FROM awards AS a WHERE a.nog = o.nog AND a.${VIGENTE})
)
SELECT
  count(*)::int AS n,
  ${mediana("dias_evaluacion")} AS dias,
  ${mediana("n_ofertas")} AS ofertas,
  ${MESES_CARGADOS} AS meses
FROM par
`;

// ponytail: expresión sobre el título en cada fila IGSS; si con 5 meses se
// vuelve lenta, un índice de expresión con codigoIgssSql('title').
export const MAX_MISMO_PRODUCTO = 10;

/** Otras unidades: la misma unidad no cuenta aunque sea otro NOG. */
const SQL_MISMO_PRODUCTO = `
SELECT
  count(*) OVER ()::int AS total,
  o.nog::text AS nog,
  o.unit_name AS unidad,
  nullif(o.n_ofertas, 0) AS ofertas,
  sum(a.amount_gtq)::text AS "montoGtq"
FROM tenders AS o
JOIN awards AS a ON a.nog = o.nog AND a.${VIGENTE}
WHERE o.title ILIKE '%igss%'
  AND ${codigoIgssSql("o.title")} = $2
  AND o.nog <> $1::bigint
  AND o.unit_gcuc IS DISTINCT FROM $3::text
GROUP BY o.nog
HAVING sum(a.amount_gtq) IS NOT NULL
ORDER BY max(a.award_date) DESC NULLS LAST, o.nog DESC
LIMIT ${MAX_MISMO_PRODUCTO}
`;

/**
 * Proceso para Análisis: la ficha, sus ofertas por precio, los procesos
 * parecidos y, si el título trae código IGSS, el mismo producto en otras
 * unidades. `null` si el NOG no existe.
 */
export async function obtenerProcesoAnalisis(
  db: Pool,
  nog: string,
): Promise<ProcesoAnalisis | null> {
  const ficha = await obtenerFicha(db, nog);
  if (ficha === null) {
    return null;
  }
  const codigo = codigoIgss(ficha.titulo);
  const [ofertas, parecidos, mismo] = await Promise.all([
    db.query<{
      posicion: number | null;
      oferentes: string[];
      monto: string | null;
      moneda: string;
      adjudicada: boolean;
    }>(SQL_OFERTAS, [nog]),
    db.query<{
      n: number;
      dias: number | null;
      ofertas: number | null;
      meses: number;
    }>(SQL_PARECIDOS, [nog]),
    codigo === null
      ? null
      : db.query<MismoProducto & { total: number }>(SQL_MISMO_PRODUCTO, [
          nog,
          codigo,
          ficha.comprador.unidadGcuc,
        ]),
  ]);
  const adjudicaciones = ficha.adjudicaciones.filter(
    (a) => a.estado !== "Inhabilitado",
  );
  const adjudicado = adjudicaciones.length > 0;
  const par = parecidos.rows[0];
  if (par === undefined) {
    throw new Error("No se pudieron contar los procesos parecidos");
  }
  const { modalidad, categoriaAprox } = ficha;
  return {
    ficha,
    codigoIgss: codigo,
    solicitud: solicitudIgss(ficha.titulo),
    adjudicaciones,
    // Un adjudicatario por fila: un consorcio repite la adjudicación.
    lotes: new Set(adjudicaciones.map((a, i) => a.id ?? i)).size > 1,
    montoAdjudicadoGtq: sumarMontos(adjudicaciones.map((a) => a.montoGtq)),
    ofertas: ofertas.rows.map((fila) => ({
      posicion: fila.posicion,
      oferentes: fila.oferentes,
      montoGtq: fila.monto,
      moneda: fila.moneda,
      resultado: !adjudicado
        ? "Sin adjudicar"
        : fila.adjudicada
          ? "Adjudicada"
          : "No adjudicada",
    })),
    parecidos:
      ficha.comprador.nit === null ||
      modalidad === null ||
      categoriaAprox === null
        ? null
        : {
            n: par.n,
            medianaDiasEvaluacion: par.dias,
            medianaOfertas: par.ofertas,
            grupo: {
              entidad: ficha.comprador.nombre,
              modalidad,
              rubro: categoriaAprox,
            },
          },
    mismoProducto:
      mismo === null
        ? null
        : {
            total: mismo.rows[0]?.total ?? 0,
            lista: mismo.rows.map((fila) => ({
              nog: fila.nog,
              unidad: fila.unidad,
              ofertas: fila.ofertas,
              montoGtq: fila.montoGtq,
            })),
          },
    meses: par.meses,
  };
}
