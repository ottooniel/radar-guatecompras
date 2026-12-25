/** El envío de cada mañana: `pnpm alertas [--dry-run] [--fecha] [--solo-correo]`. */
import { appendFile } from "node:fs/promises";
import { join } from "node:path";
import { opcionesDeConexion } from "@radar-guatecompras/core/conexion";
import { envioArchivo, envioResend } from "@radar-guatecompras/core/correo";
import { enviarAlertas } from "@radar-guatecompras/core/envio-alertas";
import { describirFallo } from "@radar-guatecompras/core/fallos";
import pg from "pg";
import {
  inicioDeCarga,
  leerConfigDeAlertas,
  saleEnRojo,
  sinCargaEsError,
} from "./alertas-config.js";
import { aplicarEntorno, exigirDatabaseUrl } from "./entorno.js";
import { raizDelRepo } from "./rutas.js";

/** Al log y al resumen del job. Sin correos ni enlaces. */
async function informar(lineas: string[]): Promise<void> {
  console.log(lineas.join("\n"));
  const resumen = process.env.GITHUB_STEP_SUMMARY;
  if (resumen) {
    await appendFile(resumen, `${lineas.join("\n\n")}\n`);
  }
}

try {
  const raiz = raizDelRepo(process.cwd());
  await aplicarEntorno(raiz);
  const databaseUrl = exigirDatabaseUrl();
  const config = leerConfigDeAlertas(
    process.argv.slice(2),
    process.env,
    databaseUrl,
  );
  const db = new pg.Pool(
    opcionesDeConexion(databaseUrl, "radar-guatecompras-alertas"),
  );
  db.on("error", () => console.error("Se cayó una conexión inactiva"));
  try {
    const { rows } = config.enSeco
      ? { rows: [true] }
      : await db.query(
          "SELECT 1 FROM etl_runs WHERE status = 'ok' AND finished_at >= $1 LIMIT 1",
          [inicioDeCarga(config.ahora)],
        );
    if (rows.length === 0) {
      const error = sinCargaEsError(config.ahora, config.trasEtl);
      await informar([
        error
          ? "No se mandó nada: la carga de hoy no terminó bien (sin etl_runs «ok» desde las 12:00 UTC)."
          : config.trasEtl
            ? "No se mandó nada: el ETL que disparó esta corrida no cargó (sin etl_runs «ok» desde las 12:00 UTC)."
            : "No se mandó nada: cron atrasado del día anterior; la carga de hoy corre a las 12:17 UTC.",
      ]);
      if (error) {
        process.exitCode = 1;
      }
    } else {
      const resumen = await enviarAlertas(db, {
        enviar:
          config.resend === null
            ? envioArchivo(join(raiz, ".correos"))
            : envioResend({
                ...config.resend,
                tiempoTotalMs: 60_000,
                intentos: 4,
              }),
        secreto: config.secreto,
        sitio: config.sitio,
        topeDiario: config.topeDiario,
        ahora: config.ahora,
        enSeco: config.enSeco,
        soloCorreo: config.soloCorreo,
      });
      await informar([
        config.enSeco ? "En seco: no se mandó nada." : "Envío de alertas",
        `Alertas revisadas: ${resumen.revisadas}`,
        `Correos ${config.enSeco ? "que saldrían" : "enviados"}: ${resumen.correos}`,
        `Compras: ${resumen.compras}`,
        `Fallidos: ${resumen.fallidos}`,
        `Direcciones rechazadas y dadas de baja: ${resumen.rechazadas}`,
        ...(resumen.bajasDetenidas
          ? [
              "Se detuvieron las bajas automáticas: revisa los errores de Resend",
            ]
          : []),
        `Alertas con error: ${resumen.errores}`,
        `Tope diario: ${resumen.tope ? `alcanzado, alertas sin mandar: ${resumen.sinMandar}` : "no se alcanzó"}`,
        ...(resumen.sinTiempo
          ? ["Se acabó el tiempo: quedaron alertas sin mandar."]
          : []),
      ]);
      if (saleEnRojo(resumen)) {
        process.exitCode = 1;
      }
    }
  } finally {
    await db.end();
  }
} catch (error) {
  console.error(describirFallo(error));
  process.exitCode = 1;
}
