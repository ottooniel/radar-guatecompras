/**
 * ¿Ya hay una carga buena de hoy? Lo pregunta el workflow del ETL antes de
 * instalar nada, así que no importa nada fuera de Node: usa el `psql` del
 * runner. `node --experimental-strip-types packages/etl/src/cli-hay-carga.ts`
 */
import { execFile } from "node:child_process";
import { appendFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

/** Desde las 08:00 UTC del día, como `inicioDeCarga` del envío. */
export const sqlDeCargaDeHoy = (ahora: Date) =>
  `SELECT 1 FROM etl_runs WHERE status = 'ok'
   AND finished_at >= '${ahora.toISOString().slice(0, 10)}T08:00:00Z' LIMIT 1`;

/** `consultar` devuelve las filas como texto; vacío si no hay ninguna. */
export async function hayCargaDeHoy(
  consultar: (sql: string) => Promise<string>,
  ahora = new Date(),
): Promise<boolean> {
  return (await consultar(sqlDeCargaDeHoy(ahora))).trim() !== "";
}

async function principal(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("Falta DATABASE_URL");
    process.exitCode = 1;
    return;
  }
  try {
    const hay = await hayCargaDeHoy(async (sql) => {
      const { stdout } = await promisify(execFile)(
        "psql",
        [url, "-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql],
        { timeout: 60_000 },
      );
      return stdout;
    });
    console.log(
      hay ? "Ya hay carga de hoy: no se repite" : "Sin carga de hoy: se carga",
    );
    if (process.env.GITHUB_OUTPUT) {
      await appendFile(process.env.GITHUB_OUTPUT, `hay=${hay}\n`);
    }
  } catch {
    // El error de execFile trae el comando, con la cadena de conexión.
    console.error("No se pudo consultar etl_runs");
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await principal();
}
