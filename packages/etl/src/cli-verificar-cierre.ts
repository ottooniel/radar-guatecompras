/**
 * Verifica la regla del cierre de ofertas contra los archivos mensuales reales
 * (la ruta /file, la misma que usa el ETL). No toca Postgres ni R2.
 *
 * Uso: pnpm exec tsx packages/etl/src/cli-verificar-cierre.ts --mes YYYY-MM
 *      [--json archivo.json]  (usa un archivo local en vez de descargar)
 *
 * Reporta: cobertura de la regla por estado, horas de cierre deducidas (los
 * cierres reales caen en horas redondas), días abierta y en evaluación por
 * modalidad, prefijos de tender.id (NOG/NPG) y casos conocidos.
 */
import { copyFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { aplanarOcds } from "./aplanar.js";
import {
  descargarZip,
  extraerJsonDelZip,
  OCDS_JSON_MAX_BYTES,
} from "./descarga.js";
import { parsearMes } from "./meses.js";

/** Casos verificados a mano en la ficha pública de Guatecompras. */
const CONOCIDOS: Record<string, { cierre: string; nota: string }> = {
  "32009046": {
    cierre: "2026-09-25 08:00",
    nota: "ficha pública: cierre 25 sep 08:00, adjudicación 12 nov (48 días)",
  },
};

const i = process.argv.indexOf("--mes");
const mes = parsearMes(process.argv[i + 1] ?? "");
const j = process.argv.indexOf("--json");
const dir = await mkdtemp(join(tmpdir(), "verificar-"));
const local = j >= 0 ? process.argv[j + 1] : undefined;
if (local === undefined) {
  await descargarZip(mes, join(dir, "mes.zip"));
  await extraerJsonDelZip(join(dir, "mes.zip"), join(dir, "mes.json"));
} else {
  await copyFile(local, join(dir, "mes.json"));
}
const metricas = await aplanarOcds({
  jsonPath: join(dir, "mes.json"),
  salidaDir: join(dir, "pq"),
  sourceMonth: mes.clave,
});
console.log(`## ${mes.clave}`);
console.log(JSON.stringify(metricas.filas));

const db = await DuckDBInstance.create();
const c = await db.connect();
await c.run("SET TimeZone = 'America/Guatemala'");
const pq = (t: string) => `'${join(dir, "pq", `${t}.parquet`)}'`;
await c.run(`
  CREATE TABLE r AS
  WITH o AS (
    SELECT nog, count(DISTINCT bid_id) AS n, max(bid_date) AS ultima
    FROM ${pq("bids")} GROUP BY nog
  ),
  a AS (SELECT nog, min(award_date) AS adj FROM ${pq("awards")} GROUP BY nog),
  c AS (
    SELECT o.nog, min(e.release_date) AS cierre
    FROM o JOIN ${pq("releases")} e ON e.nog = o.nog AND e.release_date > o.ultima
    GROUP BY o.nog
  )
  SELECT t.nog, t.status_detail, t.method_detail, t.date_published, t.tender_end,
         coalesce(o.n, 0) AS n_ofertas,
         CASE WHEN t.status_detail <> 'Vigente' THEN c.cierre END AS cierre,
         a.adj
  FROM ${pq("tenders")} t
  LEFT JOIN o USING (nog) LEFT JOIN c USING (nog) LEFT JOIN a USING (nog)
`);

async function tabla(titulo: string, sql: string): Promise<void> {
  const lector = await c.runAndReadAll(sql);
  console.log(`\n### ${titulo}`);
  console.table(lector.getRowObjectsJson());
}

await tabla(
  "Cobertura por estado",
  `SELECT status_detail, count(*) AS procesos,
          count(*) FILTER (WHERE n_ofertas > 0) AS con_ofertas,
          count(cierre) AS con_cierre,
          round(100.0 * count(cierre) / nullif(count(*) FILTER (WHERE n_ofertas > 0), 0), 1) AS pct_de_con_ofertas
   FROM r GROUP BY 1 ORDER BY 2 DESC`,
);
await tabla(
  "Minuto del cierre deducido (hora de Guatemala)",
  `SELECT strftime(cierre, '%M') AS minuto, count(*) AS n,
          round(100.0 * count(*) / sum(count(*)) OVER (), 1) AS pct
   FROM r WHERE cierre IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
);
await tabla(
  "Hora del cierre deducido",
  `SELECT strftime(cierre, '%H:%M') AS hora, count(*) AS n
   FROM r WHERE cierre IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
);
await tabla(
  "Días abierta y en evaluación por modalidad",
  `SELECT left(method_detail, 50) AS modalidad, count(cierre) AS n,
          median(date_diff('day', date_published::DATE, cierre::DATE)) AS abierta_mediana,
          quantile_cont(date_diff('day', date_published::DATE, cierre::DATE), 0.25) AS abierta_p25,
          quantile_cont(date_diff('day', date_published::DATE, cierre::DATE), 0.75) AS abierta_p75,
          median(date_diff('day', cierre::DATE, adj::DATE)) FILTER (WHERE adj >= cierre) AS evaluacion_mediana,
          count(*) FILTER (WHERE adj < cierre) AS adj_antes_de_cierre
   FROM r WHERE cierre IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
);
await tabla(
  "tender_end frente al cierre deducido",
  `SELECT count(*) AS con_ambos,
          count(*) FILTER (WHERE tender_end::DATE = cierre::DATE) AS mismo_dia,
          count(*) FILTER (WHERE tender_end::DATE = adj::DATE) AS tender_end_es_adjudicacion
   FROM r WHERE cierre IS NOT NULL AND tender_end IS NOT NULL`,
);
await tabla(
  "Prefijos de tender.id",
  `SELECT regexp_extract(json_extract_string(rec, '$.compiledRelease.tender.id'), '^([A-Z]+-[A-Z]+)', 1) AS prefijo, count(*) AS n
   FROM read_json('${join(dir, "mes.json")}', columns = {records: 'JSON[]'}, maximum_object_size = ${OCDS_JSON_MAX_BYTES}),
        UNNEST(records) AS t(rec)
   GROUP BY 1 ORDER BY 2 DESC`,
);
const nogs = Object.keys(CONOCIDOS);
await tabla(
  "Casos conocidos",
  `SELECT nog, status_detail, n_ofertas, strftime(cierre, '%Y-%m-%d %H:%M') AS cierre_deducido,
          strftime(adj, '%Y-%m-%d') AS adjudicacion,
          date_diff('day', cierre::DATE, adj::DATE) AS dias_evaluacion
   FROM r WHERE nog IN (${nogs.join(",")})`,
);
for (const [nog, caso] of Object.entries(CONOCIDOS)) {
  console.log(`esperado ${nog}: ${caso.cierre} (${caso.nota})`);
}
c.closeSync();
db.closeSync();
