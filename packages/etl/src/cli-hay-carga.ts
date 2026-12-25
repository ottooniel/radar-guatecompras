/**
 * ¿Ya hay una carga buena de hoy? Lo pregunta el workflow del ETL en los
 * disparos automáticos, con la misma conexión (y la CA) que la carga.
 */
import { appendFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { opcionesDeConexion } from "@radar-guatecompras/core/conexion";
import pg from "pg";
import { inicioDeCarga } from "./alertas-config.js";

async function hayCargaDeHoy(
  databaseUrl: string,
  ahora: Date,
): Promise<boolean> {
  const client = new pg.Client({
    ...opcionesDeConexion(databaseUrl, "radar-guatecompras-etl"),
    query_timeout: 30_000,
  });
  try {
    await client.connect();
    const { rows } = await client.query(
      "SELECT 1 FROM etl_runs WHERE status = 'ok' AND finished_at >= $1 LIMIT 1",
      [inicioDeCarga(ahora)],
    );
    return rows.length > 0;
  } finally {
    await client.end();
  }
}

/** Escribe `hay=true|false` en GITHUB_OUTPUT: con `true` no se carga. */
export async function principal(
  entorno: Record<string, string | undefined> = process.env,
  ahora = new Date(),
): Promise<void> {
  let hay = false;
  // Un cron de ayer que llega pasada la medianoche UTC cargaría ahora y otra
  // vez a las 12:17.
  if (ahora < inicioDeCarga(ahora)) {
    hay = true;
    console.log("Cron atrasado del día anterior: no se carga");
  } else {
    try {
      hay = await hayCargaDeHoy(entorno.DATABASE_URL!, ahora);
      console.log(
        hay
          ? "Ya hay carga de hoy: no se repite"
          : "Sin carga de hoy: se carga",
      );
    } catch {
      // Sin el detalle: puede traer la cadena de conexión. Un fallo del chequeo
      // no deja sin ETL el día; si la base no responde, falla la carga.
      console.log("::warning::No se pudo consultar etl_runs; se carga igual");
    }
  }
  if (entorno.GITHUB_OUTPUT) {
    await appendFile(entorno.GITHUB_OUTPUT, `hay=${hay}\n`);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await principal();
}
