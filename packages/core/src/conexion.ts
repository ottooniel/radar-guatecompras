import type { PoolConfig } from "pg";
import { CA_SUPABASE_2021 } from "./ca-supabase";

/**
 * Tope por instancia fuera del Transaction pooler.
 * En el puerto 6543 (transaction mode) el tope baja a 1.
 */
export const MAX_CONEXIONES = 3;

/**
 * Con un host de Supabase se verifica el certificado contra su CA raíz
 * (ver `opcionesTls`). La cadena no se escribe en logs.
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
    ...opcionesTls(databaseUrl),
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

const HOSTS_SUPABASE = [".supabase.com", ".supabase.co"];
const MODOS_VERIFICADOS = new Set(["require", "verify-ca", "verify-full"]);

/**
 * Con un host de Supabase y `sslmode` verify-full (o require, verify-ca o sin
 * sslmode), quita `sslmode`/`sslrootcert` de la cadena y pasa
 * `ssl: { ca, rejectUnauthorized: true }`: TLS obligatorio, CA de Supabase y
 * nombre del host comprobados. Sin esto, `pg` usa las CA del sistema y falla
 * (el certificado de Supabase no es de una CA pública).
 *
 * `sslmode=no-verify` o `disable` se respetan tal cual (vuelta atrás), igual
 * que cualquier host que no sea de Supabase (local, CI).
 */
export function opcionesTls(
  databaseUrl: string,
): Pick<PoolConfig, "connectionString" | "ssl"> {
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    return { connectionString: databaseUrl };
  }
  const host = url.hostname.toLowerCase();
  if (!HOSTS_SUPABASE.some((sufijo) => host.endsWith(sufijo))) {
    return { connectionString: databaseUrl };
  }
  const modo = url.searchParams.get("sslmode");
  if (modo !== null && !MODOS_VERIFICADOS.has(modo)) {
    return { connectionString: databaseUrl };
  }
  url.searchParams.delete("sslmode");
  url.searchParams.delete("sslrootcert");
  url.searchParams.delete("uselibpqcompat");
  return {
    connectionString: url.toString(),
    ssl: { ca: CA_SUPABASE_2021, rejectUnauthorized: true },
  };
}
