/** Argumentos y variables de `pnpm alertas`. Los mensajes nunca llevan valores. */
import { parseArgs } from "node:util";
import { REMITENTE_POR_OMISION } from "@radar-guatecompras/core/correo";
import type { ResumenDeEnvio } from "@radar-guatecompras/core/envio-alertas";

export interface ConfigDeAlertas {
  enSeco: boolean;
  soloCorreo: string | undefined;
  /**
   * Corre justo después del ETL. Si ese ETL no cargó (ya había carga o era un
   * cron atrasado), no hay nada que mandar y no es un error.
   */
  trasEtl: boolean;
  ahora: Date;
  secreto: string;
  sitio: string;
  topeDiario: number;
  /** `null`: los correos van a `.correos/`. */
  resend: { llave: string; remitente: string } | null;
}

/** Solo para escribir a archivo, fuera de GitHub. */
const SECRETO_LOCAL = "solo-para-desarrollo-local-no-es-un-secreto";

export function leerConfigDeAlertas(
  argumentos: readonly string[],
  entorno: Record<string, string | undefined>,
  databaseUrl: string,
  reloj = new Date(),
): ConfigDeAlertas {
  const { values } = parseArgs({
    args: argumentos.filter((a) => a !== "--"),
    options: {
      "dry-run": { type: "boolean", default: false },
      fecha: { type: "string" },
      "solo-correo": { type: "string" },
      "tras-etl": { type: "boolean", default: false },
    },
  });
  const enSeco = values["dry-run"];
  const produccion =
    Boolean(entorno.GITHUB_ACTIONS) ||
    !["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname);
  let ahora = reloj;
  if (values.fecha !== undefined) {
    if (!enSeco && produccion) {
      throw new Error("--fecha solo va con --dry-run fuera de producción");
    }
    ahora = new Date(`${values.fecha}T06:17:00-06:00`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(values.fecha) ||
      Number.isNaN(ahora.getTime())
    ) {
      throw new Error("--fecha es AAAA-MM-DD");
    }
  }
  const valor = (nombre: string) => entorno[nombre]?.trim() || undefined;
  const archivo =
    enSeco || (!produccion && valor("CORREO_PROVEEDOR") === "archivo");
  const exigir = (nombre: string, respaldo?: string) => {
    const leido = valor(nombre) ?? (archivo ? respaldo : undefined);
    if (leido === undefined) {
      throw new Error(`Falta ${nombre}`);
    }
    return leido;
  };
  const secreto = exigir(
    "ALERTAS_SECRETO",
    produccion ? undefined : SECRETO_LOCAL,
  );
  if (secreto.length < 32) {
    throw new Error("ALERTAS_SECRETO necesita al menos 32 caracteres");
  }
  const sitio = new URL(exigir("SITIO_URL", "https://radar.example"));
  if (!archivo && sitio.protocol !== "https:") {
    throw new Error("SITIO_URL debe ser https://");
  }
  const tope = valor("CORREO_TOPE_DIARIO") ?? "90";
  if (!/^\d+$/.test(tope)) {
    throw new Error("CORREO_TOPE_DIARIO debe ser un entero, 0 o más");
  }
  return {
    enSeco,
    soloCorreo: values["solo-correo"]?.trim().toLowerCase() || undefined,
    trasEtl: values["tras-etl"],
    ahora,
    secreto,
    sitio: sitio.origin,
    topeDiario: Number(tope),
    resend: archivo
      ? null
      : {
          llave: exigir("RESEND_API_KEY"),
          remitente: valor("ALERTAS_REMITENTE") ?? REMITENTE_POR_OMISION,
        },
  };
}

/** Si la corrida tiene que dejar el job en rojo. */
export function saleEnRojo(resumen: ResumenDeEnvio): boolean {
  return (
    resumen.fallidos > 0 ||
    resumen.errores > 0 ||
    resumen.bajasDetenidas ||
    resumen.tope ||
    resumen.sinTiempo
  );
}

/**
 * Sin carga de hoy, ¿el job sale en rojo? No si lo disparó un ETL que no cargó
 * (`--tras-etl`) ni si es un cron atrasado de ayer: antes de las 12:00 UTC la
 * carga de hoy todavía no toca.
 */
export function sinCargaEsError(ahora: Date, trasEtl: boolean): boolean {
  return !trasEtl && ahora >= inicioDeCarga(ahora);
}

/**
 * Las 12:00 UTC (6:00 a. m. en Guatemala) del día de `ahora`: desde ahí cuenta
 * la carga de hoy. Guatecompras publica un archivo al día, de madrugada: a las
 * 2:17 a. m. todavía estaba el del día anterior; a las 5:50, ya el nuevo.
 */
export function inicioDeCarga(ahora: Date): Date {
  return new Date(`${ahora.toISOString().slice(0, 10)}T12:00:00Z`);
}
