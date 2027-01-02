import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  aplicarMigraciones,
  archivosDeMigracion,
  directorioMigracionesPorDefecto,
} from "../packages/etl/src/migrar.js";
import { crearCliente } from "../packages/etl/src/postgres.js";

type Client = ReturnType<typeof crearCliente>;

const LOCALES = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "postgres"]);

/**
 * radar_web es un rol del clúster: las pruebas que le ponen LOGIN solo corren
 * contra el Postgres local (docker compose) o el servicio de CI.
 */
export function esPostgresLocal(url: string): boolean {
  if (/supabase|pooler/i.test(url)) {
    return false;
  }
  try {
    return LOCALES.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function exigirPostgresLocal(url: string | undefined): void {
  if (url !== undefined && !esPostgresLocal(url)) {
    throw new Error(
      "Esta prueba cambia el rol radar_web del clúster y solo corre contra el Postgres local o de CI (localhost, 127.0.0.1, ::1 o postgres). DATABASE_URL apunta a otro host.",
    );
  }
}

/** Un número fijo: el candado de las pruebas que dan LOGIN a radar_web. */
const CANDADO_LOGIN = 72_727_101;
/**
 * Otro para migrar: LOGIN y `ALTER ROLE … SET` escriben en catálogos distintos
 * (pg_authid y pg_db_role_setting), y el de LOGIN se retiene varios segundos.
 */
export const CANDADO_MIGRAR = 72_727_102;

/**
 * El rol es del clúster y varias pruebas corren en paralelo: cada cambio del
 * rol va con un candado en la base `postgres` (los candados son por base),
 * en una conexión propia que al cerrarse lo suelta. El mismo candado no se
 * puede anidar: la segunda conexión esperaría a la primera.
 */
export async function conCandado<T>(
  url: string,
  candado: number,
  accion: (admin: Client) => Promise<T>,
): Promise<T> {
  const destino = new URL(url);
  destino.pathname = "/postgres";
  const admin = crearCliente(destino.toString());
  await admin.connect();
  try {
    await admin.query("SELECT pg_advisory_lock($1)", [candado]);
    return await accion(admin);
  } finally {
    await admin.end();
  }
}

/**
 * Lo que escribe una fila del rol que comparten todas las bases. Si acierta de
 * más (un comentario), solo cuesta un turno.
 */
const TOCA_EL_ROL = /\b(CREATE|ALTER)\s+ROLE\s+\S+\s+(?!\s|IN\s+DATABASE)/i;

/**
 * Migra una base de prueba sin chocar con las demás. La 0012 hace ALTER ROLE
 * sobre la misma fila en todas: de las que esperan, cada COMMIT deja pasar a
 * una y a las otras les gasta uno de sus 8 intentos. Con 9 o más a la vez, a
 * alguna se le acaban y sale «tuple concurrently updated». Solo esas
 * migraciones van con candado; el resto sigue en paralelo.
 */
export async function migrarBaseDePrueba(
  databaseUrl: string,
): Promise<string[]> {
  const origen = directorioMigracionesPorDefecto();
  const directorio = await mkdtemp(join(tmpdir(), "radar-migraciones-"));
  const aplicar = () => aplicarMigraciones({ databaseUrl, directorio });
  const nuevas: string[] = [];
  try {
    for (const archivo of await archivosDeMigracion(origen)) {
      const sql = await readFile(join(origen, archivo), "utf8");
      const conRol = TOCA_EL_ROL.test(sql);
      if (conRol) {
        nuevas.push(...(await aplicar()));
      }
      await writeFile(join(directorio, archivo), sql);
      if (conRol) {
        nuevas.push(
          ...(await conCandado(databaseUrl, CANDADO_MIGRAR, aplicar)),
        );
      }
    }
    nuevas.push(...(await aplicar()));
    return nuevas;
  } finally {
    await rm(directorio, { recursive: true, force: true });
  }
}

const NOLOGIN = "ALTER ROLE radar_web WITH NOLOGIN PASSWORD NULL";

export async function cerrarLoginRadarWeb(url: string): Promise<void> {
  await conCandado(url, CANDADO_LOGIN, (admin) => admin.query(NOLOGIN));
}

/**
 * Da LOGIN a radar_web con una contraseña al azar, corre `accion` con la
 * cadena de `url` para entrar como radar_web y siempre lo deja en NOLOGIN.
 */
export async function conLoginRadarWeb<T>(
  url: string,
  accion: (urlWeb: string) => Promise<T>,
): Promise<T> {
  return conCandado(url, CANDADO_LOGIN, async (admin) => {
    const clave = randomBytes(24).toString("hex");
    try {
      await admin.query(`ALTER ROLE radar_web WITH LOGIN PASSWORD '${clave}'`);
      const destino = new URL(url);
      destino.username = "radar_web";
      destino.password = clave;
      return await accion(destino.toString());
    } finally {
      await admin.query(NOLOGIN);
    }
  });
}
