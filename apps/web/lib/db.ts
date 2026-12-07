import "server-only";
import {
  MAX_CONEXIONES,
  maxConexionesDe,
  opcionesDeConexion as opcionesDelMotor,
} from "@radar-guatecompras/core/conexion";
import { Pool, type PoolConfig } from "pg";
import { leerEntorno } from "./env";

export { MAX_CONEXIONES, maxConexionesDe };

const APLICACION = "radar-guatecompras-web";

let pool: Pool | undefined;

export function opcionesDeConexion(databaseUrl: string): PoolConfig {
  return opcionesDelMotor(databaseUrl, APLICACION);
}

export function obtenerPool(): Pool {
  if (pool !== undefined) {
    return pool;
  }
  const { DATABASE_URL: databaseUrl } = leerEntorno();
  pool = new Pool(opcionesDeConexion(databaseUrl));
  pool.on("error", () => {
    console.error("Error en una conexión inactiva del pool de Postgres");
  });
  // VERCEL_ENV y no NODE_ENV: el e2e y `next start` también son production.
  if (process.env.VERCEL_ENV === "production") {
    exigirRadarWeb(pool);
  }
  return pool;
}

const ROL_WEB = "radar_web";

/** En producción la web solo trabaja como radar_web (solo lectura). */
class RolNoPermitido extends Error {
  constructor() {
    super(`En producción la web solo consulta como ${ROL_WEB}`);
    this.name = "RolNoPermitido";
  }
}

/**
 * Antes de la primera consulta, `SELECT current_user` (una vez por instancia).
 * Se envuelve `query`, que es lo único que usa la web (no `connect`: `query`
 * lo llama por dentro).
 * Con otro rol, todas las consultas fallan. Si la base no responde, se vuelve
 * a comprobar en la siguiente.
 */
function exigirRadarWeb(destino: Pool): void {
  const consultar = destino.query.bind(destino) as (
    sql: string,
  ) => Promise<{ rows: { usuario?: string }[] }>;
  let comprobado: Promise<void> | undefined;
  const comprobar = (): Promise<void> => {
    comprobado ??= consultar("SELECT current_user AS usuario").then(
      ({ rows }) => {
        if (rows[0]?.usuario !== ROL_WEB) {
          // Sin el rol ni la cadena: solo que no es el esperado.
          console.error(
            `La web en producción no entró como ${ROL_WEB}: no hará consultas`,
          );
          throw new RolNoPermitido();
        }
      },
      (error: unknown) => {
        comprobado = undefined;
        throw error;
      },
    );
    return comprobado;
  };
  destino.query = (async (...args: Parameters<Pool["query"]>) => {
    await comprobar();
    return (consultar as (...a: unknown[]) => unknown)(...args);
  }) as Pool["query"];
}

export async function cerrarPool(): Promise<void> {
  if (pool === undefined) {
    return;
  }
  const actual = pool;
  pool = undefined;
  await actual.end();
}
