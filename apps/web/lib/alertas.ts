import "server-only";
import { join } from "node:path";
import {
  enviarConfirmaciones,
  alertaDeEnlace,
  type Alerta,
  type Destinatario,
  type Envio,
} from "@radar-guatecompras/core/alertas";
import { envioArchivo, envioResend } from "@radar-guatecompras/core/correo";
import {
  firmar,
  verificar,
  type Proposito,
} from "@radar-guatecompras/core/tokens";
import { headers } from "next/headers";
import { obtenerPool } from "./db";
import {
  alertasAbiertas,
  leerCorreo,
  urlCanonica,
  type ConfigCorreo,
} from "./env";

/** `null` si no se puede firmar ni mandar aquí; el motivo va al registro. */
export function configDeCorreo():
  { ok: true; config: ConfigCorreo } | { ok: false; mensaje: string } {
  const leido = leerCorreo();
  if (!leido.ok) {
    console.error(`Alertas sin correo: ${leido.detalle}`);
  }
  return leido;
}

/** La alerta del enlace, o `null` si el token o la alerta ya no valen. */
export async function alertaDelToken(
  token: string,
  proposito: "ver" | "editar",
): Promise<Alerta | null> {
  if (!alertasAbiertas()) {
    return null;
  }
  const leido = configDeCorreo();
  if (!leido.ok) {
    return null;
  }
  return alertaDeEnlace(
    obtenerPool(),
    leido.config.secreto,
    token,
    proposito,
    new Date(),
  );
}

/**
 * El id de un enlace de un correo ya enviado. No mira ALERTAS_ABIERTAS: esos
 * enlaces funcionan siempre.
 */
export function idDeCorreo(
  token: string,
  proposito: Extract<Proposito, "responder" | "baja" | "pausar">,
): { id: string; version: number } | null {
  const leido = configDeCorreo();
  return leido.ok
    ? verificar(leido.config.secreto, token, proposito, new Date())
    : null;
}

export async function mandarConfirmaciones(
  config: ConfigCorreo,
  alerta: Alerta,
  destinatarios: readonly Destinatario[],
): Promise<Envio[]> {
  const base = urlCanonica("/alertas/confirmar", await headers());
  if (base === null) {
    throw new Error("No se pudo armar el enlace: define SITIO_URL");
  }
  const ahora = new Date();
  return enviarConfirmaciones(obtenerPool(), alerta, destinatarios, {
    enviar:
      config.proveedor === "resend"
        ? envioResend(config)
        : envioArchivo(join(process.cwd(), ".correos")),
    enlace: (id) =>
      `${base}?t=${firmar(config.secreto, "confirmar", id, ahora)}`,
    topeDiario: config.topeDiario,
    topeConfirmaciones: config.topeConfirmaciones,
    ahora,
  });
}
