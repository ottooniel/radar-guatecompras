/**
 * Enlaces firmados: HMAC-SHA256 sobre propósito, id y vencimiento. Nada se
 * guarda en la base.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export type Proposito =
  "confirmar" | "ver" | "editar" | "responder" | "pausar" | "baja";

/** 48 horas, para confirmar un correo. */
export const VIGENCIA_CONFIRMAR_MS = 48 * 60 * 60 * 1000;

export function firmar(
  secreto: string,
  proposito: Proposito,
  id: string,
  vence: Date | null = null,
): string {
  const datos = Buffer.from(
    `${proposito}|${id}|${vence?.getTime() ?? ""}`,
  ).toString("base64url");
  return `${datos}.${firma(secreto, datos)}`;
}

/** El id, o `null` si la firma, el propósito o la fecha no valen. */
export function verificar(
  secreto: string,
  token: string,
  proposito: Proposito,
  ahora: Date,
): string | null {
  const [datos, recibida, ...resto] = token.split(".");
  if (!datos || !recibida || resto.length > 0 || token.length > 400) {
    return null;
  }
  // Se compara el texto: base64url admite variantes del último carácter.
  const a = Buffer.from(recibida);
  const b = Buffer.from(firma(secreto, datos));
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }
  const [para, id, vence] = Buffer.from(datos, "base64url")
    .toString()
    .split("|");
  if (para !== proposito || !id || vence === undefined) {
    return null;
  }
  return vence !== "" && ahora.getTime() > Number(vence) ? null : id;
}

function firma(secreto: string, datos: string): string {
  return createHmac("sha256", secreto).update(datos).digest("base64url");
}
