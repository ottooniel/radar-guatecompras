import { crearCliente } from "../packages/etl/src/postgres.js";
import { esPostgresLocal } from "./radar-web.js";

/**
 * radar_web es un rol del clúster. En un Postgres recién creado, varias
 * pruebas migran a la vez y dos `CREATE ROLE` chocan en pg_authid
 * (unique_violation), igual que el primer `ALTER ROLE ... SET`, o una prueba le quita LOGIN antes de que exista. Se crea
 * una sola vez aquí, antes de que arranquen los archivos en paralelo; la
 * migración 0012 sigue igual (en producción corre sola).
 */
export default async function prepararRadarWeb(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (url === undefined || !esPostgresLocal(url)) {
    return;
  }
  const destino = new URL(url);
  destino.pathname = "/postgres";
  const admin = crearCliente(destino.toString());
  await admin.connect();
  try {
    await admin.query(`DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radar_web') THEN
          CREATE ROLE radar_web NOLOGIN;
        END IF;
      END $$`);
    // Igual que 0012: con la fila de pg_db_role_setting ya creada, los ALTER
    // en paralelo solo la actualizan y no chocan al insertarla.
    await admin.query("ALTER ROLE radar_web SET statement_timeout = '15s'");
  } finally {
    await admin.end();
  }
}
