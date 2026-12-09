import type { z } from "zod";
import { leerBase } from "./base.js";
import { versionPaquete } from "./version.js";

const ESPERA_MS = 20_000;

export const MENSAJE_MUCHAS =
  "Radar recibió muchas consultas; intenta en un minuto";
export const MENSAJE_RED = "No se pudo consultar Radar. Intenta de nuevo.";
export const MENSAJE_TIEMPO = "Radar no respondió a tiempo. Intenta de nuevo.";
export const MENSAJE_FORMA =
  "La respuesta de Radar no tiene la forma esperada.";
export const MENSAJE_SIN_ENDPOINT =
  "La versión de Radar en esa URL todavía no tiene ese endpoint.";

export interface OpcionesCliente {
  base?: string;
  fetch?: typeof fetch;
  version?: string;
}

type Resultado<T> = { ok: true; datos: T } | { ok: false; mensaje: string };

/** Cliente HTTP de la API pública. Sin reintentos y sin secretos. */
export function crearCliente(opciones: OpcionesCliente = {}) {
  const base = leerBase(opciones.base ?? process.env.RADAR_URL);
  const pedir = opciones.fetch ?? globalThis.fetch;
  const version = opciones.version ?? versionPaquete();

  return {
    async consultar<T>(
      ruta: string,
      parametros: object,
      esquema: z.ZodType<T>,
    ): Promise<Resultado<T>> {
      if ("error" in base) {
        return { ok: false, mensaje: base.error };
      }
      const url = new URL(ruta.replace(/^\//, ""), base);
      agregar(url, parametros);
      let respuesta: Response;
      try {
        respuesta = await pedir(url, {
          headers: {
            accept: "application/json",
            "user-agent": `radar-guatecompras-mcp/${version}`,
          },
          signal: AbortSignal.timeout(ESPERA_MS),
        });
      } catch (error) {
        return { ok: false, mensaje: mensajeDeRed(error) };
      }
      if (respuesta.status === 429) {
        return { ok: false, mensaje: MENSAJE_MUCHAS };
      }
      if (respuesta.status === 404) {
        return { ok: false, mensaje: await mensaje404(respuesta) };
      }
      if (respuesta.status === 400) {
        return { ok: false, mensaje: await mensajeDeApi(respuesta) };
      }
      if (!respuesta.ok) {
        return { ok: false, mensaje: MENSAJE_RED };
      }
      let json: unknown;
      try {
        json = await respuesta.json();
      } catch {
        return { ok: false, mensaje: MENSAJE_FORMA };
      }
      const leido = esquema.safeParse(json);
      if (!leido.success) {
        return { ok: false, mensaje: MENSAJE_FORMA };
      }
      return { ok: true, datos: leido.data };
    },
  };
}

export type Cliente = ReturnType<typeof crearCliente>;

function agregar(url: URL, parametros: object): void {
  for (const [clave, valor] of Object.entries(parametros)) {
    if (typeof valor === "string" || typeof valor === "number") {
      if (valor === "") {
        continue;
      }
      url.searchParams.set(clave, String(valor));
      continue;
    }
    if (!Array.isArray(valor)) {
      continue;
    }
    for (const item of valor) {
      if (typeof item === "string" && item !== "") {
        url.searchParams.append(clave, item);
      }
    }
  }
}

async function mensaje404(respuesta: Response): Promise<string> {
  const tipo = respuesta.headers.get("content-type") ?? "";
  if (!tipo.includes("json")) {
    return MENSAJE_SIN_ENDPOINT;
  }
  try {
    const json = (await respuesta.json()) as { error?: unknown };
    if (typeof json.error === "string" && json.error.trim() !== "") {
      return json.error;
    }
  } catch {
    return MENSAJE_SIN_ENDPOINT;
  }
  return "Radar no encontró ese dato.";
}

async function mensajeDeApi(respuesta: Response): Promise<string> {
  try {
    const json = (await respuesta.json()) as { error?: unknown };
    if (typeof json.error === "string" && json.error.trim() !== "") {
      return json.error;
    }
  } catch {
    // El cuerpo no es JSON: el mensaje genérico, sin el cuerpo.
  }
  return respuesta.status === 404
    ? "Radar no encontró ese dato."
    : "Radar no aceptó la consulta.";
}

function mensajeDeRed(error: unknown): string {
  const nombre = error instanceof Error ? error.name : "";
  if (nombre === "TimeoutError" || nombre === "AbortError") {
    return MENSAJE_TIEMPO;
  }
  return MENSAJE_RED;
}
