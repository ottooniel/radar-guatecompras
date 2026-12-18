/** Envío de correo: Resend por HTTP, o a archivos en desarrollo y pruebas. */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PROMESAS, type Frecuencia } from "./alerta-borrador";

export interface Correo {
  para: string;
  asunto: string;
  html: string;
  texto: string;
  encabezados?: Record<string, string>;
  /**
   * Única por destinatario y envío: nombra el archivo y forma la
   * Idempotency-Key del lote.
   */
  referencia: string;
}

export type Enviado =
  | { estado: "enviado" | "archivo"; id: string | null }
  | {
      estado: "fallido";
      detalle: string;
      /** El código HTTP de Resend, si respondió. */
      codigo?: number;
      /** La dirección no sirve: reintentar no cambia nada. */
      definitivo?: boolean;
    };

/**
 * Un lote; devuelve un resultado por correo, en el mismo orden. `clave` es la
 * Idempotency-Key; sin ella sale de las referencias.
 */
export type EnviarCorreos = (
  correos: readonly Correo[],
  clave?: string,
) => Promise<Enviado[]>;

export const REMITENTE_POR_OMISION =
  "Radar Guatecompras <alertas@radarguatecompras.com>";
const INTENTOS = 2;
const TIEMPO_INTENTO_MS = 8000;
/** Tope de todo un envío desde la web: la persona está esperando. */
export const TIEMPO_TOTAL_MS = 15_000;

export function envioResend({
  llave,
  remitente,
  pedir = fetch,
  esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  reloj = Date.now,
  tiempoTotalMs = TIEMPO_TOTAL_MS,
  intentos = INTENTOS,
}: {
  llave: string;
  remitente: string;
  pedir?: typeof fetch;
  esperar?: (ms: number) => Promise<unknown>;
  reloj?: () => number;
  tiempoTotalMs?: number;
  intentos?: number;
}): EnviarCorreos {
  // https://resend.com/docs/api-reference/emails/send-batch-emails
  const lote = async (
    correos: readonly Correo[],
    clave: string,
    fin: number,
  ): Promise<Enviado[]> => {
    const cuerpo = JSON.stringify(
      correos.map((c) => ({
        from: remitente,
        to: [c.para],
        subject: c.asunto,
        html: c.html,
        text: c.texto,
        headers: c.encabezados,
      })),
    );
    let rechazado = false;
    let codigo: number | undefined;
    let definitivo = false;
    let detalle = "Se acabó el tiempo de envío";
    for (let intento = 1; intento <= intentos; intento += 1) {
      const queda = fin - reloj();
      if (queda <= 0) {
        break;
      }
      let espera = 500;
      codigo = undefined;
      try {
        const respuesta = await pedir("https://api.resend.com/emails/batch", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${llave}`,
            "Content-Type": "application/json",
            "Idempotency-Key": clave,
            "User-Agent": "radar-guatecompras",
          },
          body: cuerpo,
          signal: AbortSignal.timeout(Math.min(TIEMPO_INTENTO_MS, queda)),
        });
        if (respuesta.ok) {
          const { data } = (await respuesta.json()) as {
            data?: { id?: string }[];
          };
          return correos.map((_, i) => ({
            estado: "enviado",
            id: data?.[i]?.id ?? null,
          }));
        }
        // Solo el código: el cuerpo del error puede traer el correo.
        detalle = `Resend respondió ${respuesta.status}`;
        codigo = respuesta.status;
        if (respuesta.status !== 429 && respuesta.status < 500) {
          // 409: la clave ya se usó; reintentar con otras duplicaría.
          rechazado = respuesta.status !== 409;
          // Solo al escribirle a una sola persona se sabe que es su dirección.
          definitivo =
            correos.length === 1 &&
            (codigo === 400 || codigo === 422) &&
            (await esDeLaDireccion(respuesta));
          break;
        }
        const segundos = Number(respuesta.headers.get("retry-after"));
        if (segundos > 0) {
          espera = segundos * 1000;
        }
      } catch {
        codigo = undefined;
        detalle = "No se pudo conectar con Resend";
      }
      // Si la espera no cabe en lo que queda, ya no se reintenta.
      if (intento === intentos || espera >= fin - reloj()) {
        break;
      }
      await esperar(espera);
    }
    // El lote es todo o nada: un destinatario malo no deja sin correo a los
    // demás.
    if (rechazado && correos.length > 1) {
      const sueltos: Enviado[] = [];
      for (const correo of correos) {
        sueltos.push(
          ...(await lote([correo], `${clave}-${huella([correo])}`, fin)),
        );
      }
      return sueltos;
    }
    return correos.map(() => ({
      estado: "fallido",
      detalle,
      ...(codigo !== undefined && { codigo }),
      ...(definitivo && { definitivo }),
    }));
  };
  return async (correos, clave) =>
    correos.length === 0
      ? []
      : lote(
          correos,
          clave ?? `lote-${huella(correos)}`,
          reloj() + tiempoTotalMs,
        );
}

/**
 * Da de baja, así que solo vale el error que nombra el campo `to`. Cualquier
 * otra cosa es un fallo normal. El cuerpo solo se mira aquí.
 * https://resend.com/docs/api-reference/errors
 */
async function esDeLaDireccion(respuesta: Response): Promise<boolean> {
  const { name, message } = (await respuesta.json().catch(() => ({}))) as {
    name?: string;
    message?: string;
  };
  return (
    name === "validation_error" && /`to`|\bto field\b/i.test(message ?? "")
  );
}

function huella(correos: readonly Correo[]): string {
  return createHash("sha256")
    .update(correos.map((c) => c.referencia).join("|"))
    .digest("hex");
}

/** Escribe cada correo en `directorio`. En la consola, nunca el enlace. */
export function envioArchivo(directorio: string): EnviarCorreos {
  return async (correos) => {
    await mkdir(directorio, { recursive: true });
    const salida: Enviado[] = [];
    for (const { para, asunto, html, referencia } of correos) {
      const ruta = join(
        directorio,
        `${referencia.replace(/[^\w-]/g, "_")}.html`,
      );
      await writeFile(
        ruta,
        // Escapados: ni «-->» ni una etiqueta salen del comentario.
        `<!-- para: ${escapar(para)} · asunto: ${escapar(asunto)} -->\n${html}`,
      );
      console.info(`Correo en ${ruta}`);
      salida.push({ estado: "archivo", id: null });
    }
    return salida;
  };
}

/** Confirmación: tablas y estilos en línea, sin imágenes ni seguimiento. */
export function correoDeConfirmacion({
  enlace,
  resumen,
  frecuencia,
}: {
  frecuencia: Frecuencia;
  enlace: string;
  /** «cloro, escobas · Guatemala» */
  resumen: string;
}): Pick<Correo, "asunto" | "html" | "texto"> {
  const promesa = PROMESAS[frecuencia];
  const vence = "El enlace vence en 48 horas.";
  const ignora =
    "Si no pediste esta alerta, no hagas nada: sin confirmar no te escribimos.";
  const privacidad = new URL("/privacidad", enlace).toString();
  return {
    asunto: "Confirma tu alerta de Radar Guatecompras",
    texto: [
      "Confirma tu alerta de Radar Guatecompras",
      `Alerta: ${resumen}`,
      `Confirma tu correo aquí: ${enlace}`,
      promesa,
      `${vence} ${ignora}`,
      `Qué hacemos con tu correo: ${privacidad}`,
    ].join("\n\n"),
    html: `<!doctype html>
<html lang="es"><body style="margin:0;background:#F6F7F9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #E3E7EF;">
<tr><td style="font-family:Arial,sans-serif;color:#0B1B3B;padding:24px;font-size:15px;line-height:1.55;">
<p style="margin:0 0 16px;font-size:13px;color:#5B6882;">Radar Guatecompras</p>
<h1 style="margin:0 0 12px;font-size:22px;">Confirma tu alerta</h1>
<p style="margin:0 0 20px;">Alerta: <strong>${escapar(resumen)}</strong></p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#0E7C66;border-radius:8px;">
<a href="${escapar(enlace)}" style="display:inline-block;padding:13px 20px;color:#FFFFFF;font-weight:bold;text-decoration:none;">Confirmar mi correo</a>
</td></tr></table>
<p style="margin:20px 0 0;">${promesa}</p>
<p style="margin:12px 0 0;font-size:13px;color:#5B6882;">${vence} ${ignora}</p>
<p style="margin:12px 0 0;font-size:13px;color:#5B6882;"><a href="${escapar(privacidad)}" style="color:#5B6882;">Qué hacemos con tu correo</a></p>
</td></tr></table>
</td></tr></table>
</body></html>`,
  };
}

export function escapar(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
