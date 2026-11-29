import type { PoolConfig } from "pg";

/**
 * Tope por instancia fuera del Transaction pooler.
 * En el puerto 6543 (transaction mode) el tope baja a 1.
 */
export const MAX_CONEXIONES = 3;

/**
 * Pasa `DATABASE_URL` tal cual. `pg` 8 entiende `sslmode=no-verify`
 * y deja `rejectUnauthorized` en false. La cadena no se escribe en logs.
 *
 * Las consultas del motor usan `query(texto, valores)` sin `name`.
 * El Transaction pooler (puerto 6543) no conserva sentencias preparadas
 * con nombre; las consultas sin nombre sí pasan.
 *
 * La usan la web y cualquier proceso que corra el motor fuera de Next
 * (por ejemplo, el envío de alertas), cada uno con su `aplicacion`.
 */
export function opcionesDeConexion(
  databaseUrl: string,
  aplicacion: string,
): PoolConfig {
  return {
    connectionString: databaseUrl,
    max: maxConexionesDe(databaseUrl),
    application_name: aplicacion,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  };
}

export function maxConexionesDe(databaseUrl: string): number {
  if (puertoDe(databaseUrl) === "6543") {
    return 1;
  }
  return MAX_CONEXIONES;
}

function puertoDe(databaseUrl: string): string {
  try {
    return new URL(databaseUrl).port;
  } catch {
    const coincidencia = /:(\d+)(?:\/|\?|$)/.exec(databaseUrl);
    return coincidencia?.[1] ?? "";
  }
}
