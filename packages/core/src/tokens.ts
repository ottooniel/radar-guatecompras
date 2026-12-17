/**
 * Enlaces firmados: HMAC-SHA256 sobre propósito, id, vencimiento y versión.
 * Los tokens no se guardan: solo la versión, en la alerta.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export type Proposito =
  "confirmar" | "ver" | "editar" | "responder" | "pausar" | "baja";

const DIA_MS = 24 * 60 * 60 * 1000;

/** `null`: no vence. Ver la bandeja, «¿Te sirve?» y la baja siguen sirviendo. */
export const VIGENCIA_MS: Record<Proposito, number | null> = {
  confirmar: 2 * DIA_MS,
  editar: 30 * DIA_MS,
  pausar: 30 * DIA_MS,
  ver: null,
  baja: null,
  responder: null,
};

/**
 * Estos llevan la versión de enlaces de la alerta y dejan de valer cuando
 * sube. `baja` es por destinatario y no depende de ella.
 */
export const CON_VERSION: ReadonlySet<Proposito> = new Set([
  "ver",
  "editar",
  "pausar",
]);

export function firmar(
  secreto: string,
  proposito: Proposito,
  id: string,
  ahora: Date,
  version = 0,
): string {
  const vigencia = VIGENCIA_MS[proposito];
  const vence = vigencia === null ? "" : ahora.getTime() + vigencia;
  const datos = Buffer.from(`${proposito}|${id}|${vence}|${version}`).toString(
    "base64url",
  );
  return `${datos}.${firma(secreto, datos)}`;
}

/** Id y versión, o `null` si la firma, el propósito o la fecha no valen. */
export function verificar(
  secreto: string,
  token: string,
  proposito: Proposito,
  ahora: Date,
): { id: string; version: number } | null {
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
  const [para, id, vence, version] = Buffer.from(datos, "base64url")
    .toString()
    .split("|");
  if (para !== proposito || !id || vence === undefined) {
    return null;
  }
  return vence !== "" && ahora.getTime() > Number(vence)
    ? null
    : { id, version: Number(version ?? 0) };
}

/**
 * La IP se guarda así, nunca en claro. En IPv6 cuenta el prefijo /64: una
 * conexión normal tiene un /64 entero para rotar direcciones.
 */
export function huellaDeIp(secreto: string, ip: string): string {
  return firma(secreto, `ip:${prefijoDeIp(ip)}`);
}

/** IPv4 (también «::ffff:1.2.3.4») entera; IPv6, sus primeros 4 grupos. */
function prefijoDeIp(ip: string): string {
  if (!ip.includes(":") || ip.includes(".")) {
    return ip.slice(ip.lastIndexOf(":") + 1);
  }
  const [antes = "", despues] = ip.toLowerCase().split("%")[0]!.split("::");
  const izquierda = antes === "" ? [] : antes.split(":");
  const derecha = !despues ? [] : despues.split(":");
  const ceros = Array<string>(
    despues === undefined
      ? 0
      : Math.max(0, 8 - izquierda.length - derecha.length),
  ).fill("0");
  return [...izquierda, ...ceros, ...derecha]
    .slice(0, 4)
    .map((grupo) => grupo.replace(/^0+(?=.)/, ""))
    .join(":");
}

function firma(secreto: string, datos: string): string {
  return createHmac("sha256", secreto).update(datos).digest("base64url");
}
