import "server-only";
import { join } from "node:path";
import {
  enviarConfirmaciones,
  leerAlerta,
  type Alerta,
  type Destinatario,
  type Envio,
} from "@radar-guatecompras/core/alertas";
import { envioArchivo, envioResend } from "@radar-guatecompras/core/correo";
import {
  firmar,
  verificar,
  VIGENCIA_CONFIRMAR_MS,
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
  proposito: Proposito,
): Promise<Alerta | null> {
  if (!alertasAbiertas()) {
    return null;
  }
  const leido = configDeCorreo();
  if (!leido.ok) {
    return null;
  }
  const id = verificar(leido.config.secreto, token, proposito, new Date());
  return id === null ? null : leerAlerta(obtenerPool(), id);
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
  const vence = new Date(ahora.getTime() + VIGENCIA_CONFIRMAR_MS);
  return enviarConfirmaciones(obtenerPool(), alerta, destinatarios, {
    enviar:
      config.proveedor === "resend"
        ? envioResend(config)
        : envioArchivo(join(process.cwd(), ".correos")),
    enlace: (id) =>
      `${base}?t=${firmar(config.secreto, "confirmar", id, vence)}`,
    topeDiario: config.topeDiario,
    ahora,
  });
}
