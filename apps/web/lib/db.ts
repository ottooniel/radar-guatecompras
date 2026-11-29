import {
  MAX_CONEXIONES,
  maxConexionesDe,
  opcionesDeConexion as opcionesDelMotor,
} from "@radar-guatecompras/core/conexion";
import { Pool, type PoolConfig } from "pg";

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
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl === undefined || databaseUrl === "") {
    throw new Error(
      "Falta DATABASE_URL. En local, copia apps/web/.env.example a apps/web/.env.local.",
    );
  }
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
