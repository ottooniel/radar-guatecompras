import type { Pool } from "pg";
import { UNIVERSO } from "./analisis";

interface Conteo {
  clave: string | null;
  n: number;
}
export interface CifrasTablero {
  meses: { mes: string; n: number; monto: number | null; dias: number }[];
  entidades: (Conteo & { clave: string })[];
  modalidades: Conteo[];
  ofertas: Conteo[];
}

// El índice incluye cierre y días, pero no fecha_adjudicacion.
export const SQL_TABLERO = `
WITH f AS MATERIALIZED (
 SELECT to_char((t.cierre_ofertas AT TIME ZONE 'America/Guatemala')::date + t.dias_evaluacion, 'YYYY-MM') mes,
 t.monto_adjudicado_gtq monto, t.dias_evaluacion dias, t.buyer_nit entidad,
 t.method_detail modalidad, CASE WHEN t.n_ofertas > 0 THEN least(t.n_ofertas,6) END ofertas
 FROM tenders t WHERE ${UNIVERSO} AND ($1::text IS NULL OR t.method_detail = $1)
)
SELECT
 ARRAY(SELECT to_jsonb(m) FROM (
 SELECT mes,count(*) n,percentile_cont(0.5) within group(order by monto::float8) monto,
 percentile_cont(0.5) within group(order by dias) dias FROM f GROUP BY mes ORDER BY mes
 ) m) meses,
 ARRAY(SELECT to_jsonb(e) FROM (
 SELECT entidad clave,count(*) n FROM f WHERE entidad IS NOT NULL GROUP BY entidad ORDER BY n DESC, entidad LIMIT 8
 ) e) entidades,
 ARRAY(SELECT to_jsonb(d) FROM (
 SELECT modalidad clave,count(*) n FROM f GROUP BY modalidad ORDER BY n DESC, modalidad
 ) d) modalidades,
 ARRAY(SELECT jsonb_build_object('clave',s.i::text,'n',coalesce(o.n,0))
 FROM (VALUES (1),(2),(3),(4),(5),(6),(NULL)) s(i)
 LEFT JOIN (SELECT ofertas,count(*) n FROM f GROUP BY ofertas) o ON o.ofertas IS NOT DISTINCT FROM s.i
 ORDER BY s.i) ofertas
`;

export async function cifrasTablero(db: Pool, modalidad: string | null = null) {
  const { rows } = await db.query<CifrasTablero>(SQL_TABLERO, [modalidad]);
  if (!rows[0]) throw new Error("No se pudo calcular el tablero");
  return rows[0];
}
