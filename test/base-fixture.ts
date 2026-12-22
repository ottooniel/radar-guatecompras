import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { aplanarOcds } from "../packages/etl/src/aplanar.js";
import { cargarOcds } from "../packages/etl/src/cargar.js";
import { guardarManifest } from "../packages/etl/src/manifest.js";
import {
  aplicarMigraciones,
  directorioMigracionesPorDefecto,
} from "../packages/etl/src/migrar.js";
import { crearCliente } from "../packages/etl/src/postgres.js";
import { directorioOcds, rutaManifest } from "../packages/etl/src/rutas.js";

const FIXTURES = {
  "2026-11": { archivo: "2026-11-muestra.json", records: 200 },
  // 8 reales de dic 2026, bajados el 21: ya traen el cierre publicado.
  "2026-12": { archivo: "2026-12-cierres.json", records: 8 },
} as const;

/**
 * Crea de cero la base `nombre` en el servidor de `databaseUrl` y le carga el
 * fixture real con el cargador del ETL. Devuelve la cadena de esa base. Cada
 * archivo de pruebas usa su propio nombre porque corren en paralelo.
 */
export async function crearBaseConFixture(
  databaseUrl: string,
  nombre: `radar_${string}_test` | "radar_e2e",
  clave: keyof typeof FIXTURES = "2026-11",
): Promise<string> {
  const { archivo, records } = FIXTURES[clave];
  const admin = new URL(databaseUrl);
  admin.pathname = "/postgres";
  const client = crearCliente(admin.toString());
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS ${nombre} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${nombre}`);
  } finally {
    await client.end();
  }
  const destino = new URL(databaseUrl);
  destino.pathname = `/${nombre}`;
  const url = destino.toString();

  await aplicarMigraciones({
    databaseUrl: url,
    directorio: directorioMigracionesPorDefecto(),
  });
  const raiz = await mkdtemp(join(tmpdir(), "radar-fixture-"));
  try {
    await aplanarOcds({
      jsonPath: fileURLToPath(
        new URL(`../packages/etl/test/fixtures/${archivo}`, import.meta.url),
      ),
      salidaDir: directorioOcds(raiz, {
        anio: 2026,
        mes: Number(clave.slice(5)),
        clave,
      }),
      sourceMonth: clave,
    });
    await guardarManifest(rutaManifest(raiz), {
      meses: {
        [clave]: {
          sha256: "ab".repeat(32),
          records,
          procesado_en: "2026-11-24T00:00:00.000Z",
        },
      },
    });
    await cargarOcds({
      raiz,
      databaseUrl: url,
      desde: clave,
      hasta: clave,
      log: () => undefined,
    });
  } finally {
    await rm(raiz, { recursive: true, force: true });
  }
  return url;
}
