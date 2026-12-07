import { randomBytes } from "node:crypto";

/** Lo único que se usa del cliente de pg (test/ no tiene pg como dependencia). */
interface Admin {
  query(sql: string): Promise<unknown>;
}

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

export async function cerrarLoginRadarWeb(admin: Admin): Promise<void> {
  await admin.query("RESET ROLE");
  await admin.query("ALTER ROLE radar_web WITH NOLOGIN PASSWORD NULL");
}

/**
 * Da LOGIN a radar_web con una contraseña al azar, corre `accion` con la
 * cadena para entrar como radar_web y siempre lo deja en NOLOGIN.
 */
export async function conLoginRadarWeb<T>(
  admin: Admin,
  url: string,
  accion: (urlWeb: string) => Promise<T>,
): Promise<T> {
  const clave = randomBytes(24).toString("hex");
  try {
    await admin.query(`ALTER ROLE radar_web WITH LOGIN PASSWORD '${clave}'`);
    const destino = new URL(url);
    destino.username = "radar_web";
    destino.password = clave;
    return await accion(destino.toString());
  } finally {
    await cerrarLoginRadarWeb(admin);
  }
}
