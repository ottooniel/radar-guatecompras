/** Envío de correo: Resend por HTTP, o a archivos en desarrollo y pruebas. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PROMESAS, type Frecuencia } from "./alerta-borrador";

export interface Correo {
  para: string;
  asunto: string;
  html: string;
  texto: string;
  encabezados?: Record<string, string>;
  /** Un reintento con la misma clave no duplica el correo. */
  idempotencia: string;
}

export type Enviado =
  | { estado: "enviado" | "archivo"; id: string | null }
  | { estado: "fallido"; detalle: string };

export type EnviarCorreo = (correo: Correo) => Promise<Enviado>;

const INTENTOS = 3;
const ESPERA_MAX_MS = 5000;

export function envioResend({
  llave,
  remitente,
  pedir = fetch,
  esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
}: {
  llave: string;
  remitente: string;
  pedir?: typeof fetch;
  esperar?: (ms: number) => Promise<unknown>;
}): EnviarCorreo {
  return async ({ para, asunto, html, texto, encabezados, idempotencia }) => {
    let detalle = "";
    for (let intento = 1; intento <= INTENTOS; intento += 1) {
      let espera = 500 * intento;
      try {
        const respuesta = await pedir("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${llave}`,
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencia,
          },
          body: JSON.stringify({
            from: remitente,
            to: [para],
            subject: asunto,
            html,
            text: texto,
            headers: encabezados,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (respuesta.ok) {
          const cuerpo = (await respuesta.json()) as { id?: string };
          return { estado: "enviado", id: cuerpo.id ?? null };
        }
        // Solo el código: el cuerpo del error puede traer el correo.
        detalle = `Resend respondió ${respuesta.status}`;
        if (respuesta.status !== 429 && respuesta.status < 500) {
          break;
        }
        const segundos = Number(respuesta.headers.get("retry-after"));
        if (segundos > 0) {
          espera = segundos * 1000;
        }
      } catch {
        detalle = "No se pudo conectar con Resend";
      }
      if (intento < INTENTOS) {
        await esperar(Math.min(espera, ESPERA_MAX_MS));
      }
    }
    return { estado: "fallido", detalle };
  };
}

/** Escribe cada correo en `directorio` y su primer enlace en la consola. */
export function envioArchivo(directorio: string): EnviarCorreo {
  return async ({ para, asunto, html, texto, idempotencia }) => {
    await mkdir(directorio, { recursive: true });
    const nombre = idempotencia.replace(/[^\w-]/g, "_");
    await writeFile(
      join(directorio, `${nombre}.html`),
      `<!-- para: ${para} · asunto: ${asunto} -->\n${html}`,
    );
    console.info(`Correo en ${nombre}.html: ${/https?:\/\/\S+/.exec(texto)}`);
    return { estado: "archivo", id: null };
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
  return {
    asunto: "Confirma tu alerta de Radar Guatecompras",
    texto: [
      "Confirma tu alerta de Radar Guatecompras",
      `Alerta: ${resumen}`,
      `Confirma tu correo aquí: ${enlace}`,
      promesa,
      `${vence} ${ignora}`,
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
</td></tr></table>
</td></tr></table>
</body></html>`,
  };
}

function escapar(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
