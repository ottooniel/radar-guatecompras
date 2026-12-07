import { randomBytes } from "node:crypto";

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

/** Un número fijo: el candado de las pruebas que cambian radar_web. */
const CANDADO = 72_727_101;

/**
 * El rol es del clúster y varias pruebas corren en paralelo: cada cambio de
 * LOGIN va con un candado en la base `postgres` (los candados son por base),
 * en una conexión propia que al cerrarse lo suelta.
 */
async function conCandado<T>(
  url: string,
  accion: (admin: Client) => Promise<T>,
): Promise<T> {
  const destino = new URL(url);
  destino.pathname = "/postgres";
  const admin = crearCliente(destino.toString());
  await admin.connect();
  try {
    await admin.query("SELECT pg_advisory_lock($1)", [CANDADO]);
    return await accion(admin);
  } finally {
    await admin.end();
  }
}

const NOLOGIN = "ALTER ROLE radar_web WITH NOLOGIN PASSWORD NULL";

export async function cerrarLoginRadarWeb(url: string): Promise<void> {
  await conCandado(url, (admin) => admin.query(NOLOGIN));
}

/**
 * Da LOGIN a radar_web con una contraseña al azar, corre `accion` con la
 * cadena de `url` para entrar como radar_web y siempre lo deja en NOLOGIN.
 */
export async function conLoginRadarWeb<T>(
  url: string,
  accion: (urlWeb: string) => Promise<T>,
): Promise<T> {
  return conCandado(url, async (admin) => {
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
