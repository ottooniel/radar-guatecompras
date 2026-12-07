import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, readFile, stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as ReadableStreamWeb } from "node:stream/web";
import { Unzip, UnzipInflate, unzipSync } from "fflate";
import type { Mes } from "./meses.js";

const ORIGEN = "https://ocds.guatecompras.gt/file";
const AGENTE = "radar-guatecompras-etl";

/*
 * El SHA viene del mismo servidor que el ZIP: detecta corrupción, no un
 * servidor comprometido. Lo que protege la memoria y el disco son estos topes.
 * Mayor medido (dic 2025 a nov 2026): ZIP 39 229 577 bytes y JSON 286 704 974
 * bytes (mayo 2026). Los topes son unas 3 veces eso.
 */
export const OCDS_ZIP_MAX_BYTES = topeDeEntorno(
  "OCDS_ZIP_MAX_BYTES",
  120_000_000,
);
/** También es el maximum_object_size de DuckDB: el JSON es un solo objeto. */
export const OCDS_JSON_MAX_BYTES = topeDeEntorno(
  "OCDS_JSON_MAX_BYTES",
  900_000_000,
);

function topeDeEntorno(nombre: string, porDefecto: number): number {
  const valor = process.env[nombre]?.trim();
  if (valor === undefined || valor === "") {
    return porDefecto;
  }
  const bytes = Number(valor);
  if (!Number.isSafeInteger(bytes) || bytes <= 0) {
    throw new Error(`${nombre} debe ser un número entero de bytes mayor a 0`);
  }
  return bytes;
}

export function urlOcds(tipo: "json" | "sha", mes: Mes): string {
  return `${ORIGEN}/${tipo}/${mes.anio}/${mes.mes}`;
}

export async function descargarSha(mes: Mes): Promise<string> {
  const url = urlOcds("sha", mes);
  return conReintentos(async () => {
    const respuesta = await fetch(url, {
      headers: { "user-agent": AGENTE },
      signal: AbortSignal.timeout(60_000),
    });
    rechazarMesAusente(respuesta, url);
    if (respuesta.status >= 400 && respuesta.status < 500) {
      throw new ErrorPermanente(`HTTP ${respuesta.status} ${url}`);
    }
    if (!respuesta.ok) {
      throw new Error(`HTTP ${respuesta.status} ${url}`);
    }
    const texto = (await respuesta.text()).trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(texto)) {
      throw new ErrorPermanente(`El SHA de ${url} no tiene 64 hexadecimales`);
    }
    return texto;
  });
}

export async function descargarZip(
  mes: Mes,
  destino: string,
  maxBytes = OCDS_ZIP_MAX_BYTES,
): Promise<void> {
  const url = urlOcds("json", mes);
  await conReintentos(async () => {
    const respuesta = await fetch(url, {
      headers: { "user-agent": AGENTE },
      signal: AbortSignal.timeout(180_000),
    });
    rechazarMesAusente(respuesta, url);
    if (respuesta.status >= 400 && respuesta.status < 500) {
      throw new ErrorPermanente(`HTTP ${respuesta.status} ${url}`);
    }
    if (!respuesta.ok || respuesta.body === null) {
      throw new Error(`HTTP ${respuesta.status} ${url}`);
    }
    const declarado = Number(respuesta.headers.get("content-length"));
    if (declarado > maxBytes) {
      await respuesta.body.cancel();
      throw new ErrorPermanente(
        `El ZIP de ${url} declara ${declarado} bytes y el tope es ${maxBytes} (OCDS_ZIP_MAX_BYTES)`,
      );
    }
    // El content-length puede mentir: se cuentan los bytes que llegan.
    let recibidos = 0;
    await pipeline(
      // El tipo de Node: con la lib DOM (tsconfig de la raíz) no coinciden.
      Readable.fromWeb(respuesta.body as ReadableStreamWeb<Uint8Array>),
      async function* (fuente: AsyncIterable<Uint8Array>) {
        for await (const parte of fuente) {
          recibidos += parte.byteLength;
          if (recibidos > maxBytes) {
            throw new ErrorPermanente(
              `El ZIP de ${url} pasa el tope de ${maxBytes} bytes (OCDS_ZIP_MAX_BYTES)`,
            );
          }
          yield parte;
        }
      },
      createWriteStream(destino),
    );
  });
}

/**
 * El ZIP trae un solo JSON. El SHA publicado es de esos bytes, no del ZIP.
 * Primero se lee el directorio central (sin descomprimir) y después se
 * descomprime a disco por partes, contando los bytes reales.
 */
export async function extraerJsonDelZip(
  zipPath: string,
  destino: string,
  maxBytes = OCDS_JSON_MAX_BYTES,
): Promise<void> {
  const { size } = await stat(zipPath);
  if (size > OCDS_ZIP_MAX_BYTES) {
    throw new Error(
      `El ZIP pesa ${size} bytes y el tope es ${OCDS_ZIP_MAX_BYTES} (OCDS_ZIP_MAX_BYTES)`,
    );
  }
  const comprimido = new Uint8Array(await readFile(zipPath));
  const entradas: { name: string; originalSize: number }[] = [];
  unzipSync(comprimido, {
    filter: (entrada) => {
      entradas.push(entrada);
      return false;
    },
  });
  const jsons = entradas.filter(({ name, originalSize }) => {
    const base = name.split("/").pop() ?? "";
    return base.endsWith(".json") && originalSize > 0;
  });
  const unico = jsons[0];
  if (jsons.length !== 1 || unico === undefined) {
    throw new Error(`El ZIP debe traer un solo JSON y trajo ${jsons.length}`);
  }
  if (unico.originalSize > maxBytes) {
    throw new Error(
      `El JSON del ZIP declara ${unico.originalSize} bytes y el tope es ${maxBytes} (OCDS_JSON_MAX_BYTES)`,
    );
  }
  await descomprimirEntrada(comprimido, unico.name, destino, maxBytes);
}

/** El tamaño declarado puede mentir: se corta al pasar el tope real. */
async function descomprimirEntrada(
  zip: Uint8Array,
  nombre: string,
  destino: string,
  maxBytes: number,
): Promise<void> {
  const salida = await open(destino, "w");
  try {
    const pendientes: Uint8Array[] = [];
    let escritos = 0;
    let completo = false;
    let fallo: Error | undefined;
    const lector = new Unzip((archivo) => {
      if (archivo.name !== nombre) {
        return;
      }
      archivo.ondata = (error, parte, final) => {
        if (fallo !== undefined) {
          return;
        }
        if (error !== null) {
          fallo = error;
          return;
        }
        escritos += parte.byteLength;
        if (escritos > maxBytes) {
          fallo = new Error(
            `El JSON del ZIP pasa el tope de ${maxBytes} bytes al descomprimir (OCDS_JSON_MAX_BYTES)`,
          );
          return;
        }
        pendientes.push(parte);
        completo = final;
      };
      archivo.start();
    });
    lector.register(UnzipInflate);
    // ponytail: un paso de 16 KB comprimidos descomprime a lo más ~16 MB.
    const PASO = 16 * 1024;
    for (let i = 0; i < zip.length && fallo === undefined; i += PASO) {
      lector.push(zip.subarray(i, i + PASO), i + PASO >= zip.length);
      for (const parte of pendientes.splice(0)) {
        await salida.write(parte);
      }
    }
    if (fallo !== undefined) {
      throw fallo;
    }
    if (!completo) {
      throw new Error("El JSON del ZIP quedó incompleto");
    }
  } finally {
    await salida.close();
  }
}

export async function sha256Archivo(ruta: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(ruta), hash);
  return hash.digest("hex");
}

class ErrorPermanente extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorPermanente";
  }
}

/** El mes todavía no está en Guatecompras. No se reintenta. */
export class MesNoPublicado extends ErrorPermanente {
  constructor(status: number, url: string) {
    super(`HTTP ${status} ${url}`);
    this.name = "MesNoPublicado";
  }
}

/**
 * Un mes sin archivo responde 204 y cuerpo vacío. 404 se trata igual.
 * Un 200 con SHA inválido, un 4xx distinto o un 5xx no entran aquí.
 */
function rechazarMesAusente(respuesta: Response, url: string): void {
  if (respuesta.status === 204 || respuesta.status === 404) {
    throw new MesNoPublicado(respuesta.status, url);
  }
}

async function conReintentos<T>(accion: () => Promise<T>): Promise<T> {
  let ultimo: unknown;
  for (let intento = 1; intento <= 3; intento += 1) {
    try {
      return await accion();
    } catch (error) {
      if (error instanceof ErrorPermanente) {
        throw error;
      }
      ultimo = error;
      if (intento === 3) {
        break;
      }
      await new Promise((resolver) => {
        setTimeout(resolver, 1000 * intento);
      });
    }
  }
  throw ultimo instanceof Error ? ultimo : new Error(String(ultimo));
}
