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
  return pool;
}

export async function cerrarPool(): Promise<void> {
  if (pool === undefined) {
    return;
  }
  const actual = pool;
  pool = undefined;
  await actual.end();
}
