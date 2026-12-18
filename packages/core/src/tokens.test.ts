import { describe, expect, it } from "vitest";
import { firmar, huellaDeIp, verificar } from "./tokens";

const SECRETO = "secreto-de-prueba-de-mas-de-32-caracteres";
const AHORA = new Date("2026-11-24T12:00:00-06:00");
const DIA = 24 * 60 * 60 * 1000;
const en = (dias: number) => new Date(AHORA.getTime() + dias * DIA);
const token = firmar(SECRETO, "confirmar", "id-1", AHORA);

describe("tokens firmados", () => {
  it("la firma válida pasa y trae la versión", () => {
    expect(verificar(SECRETO, token, "confirmar", AHORA)).toEqual({
      id: "id-1",
      version: 0,
    });
    const ver = firmar(SECRETO, "ver", "a", AHORA, 3);
    expect(verificar(SECRETO, ver, "ver", AHORA)).toEqual({
      id: "a",
      version: 3,
    });
  });

  it("alterado, con otro propósito o con otro secreto falla", () => {
    const [datos, firma] = token.split(".") as [string, string];
    const otroId = Buffer.from(`confirmar|id-2|${en(2).getTime()}|0`).toString(
      "base64url",
    );
    for (const malo of [
      `${otroId}.${firma}`,
      `${datos}.${firma.slice(0, -1)}${firma.endsWith("A") ? "B" : "A"}`,
      `${datos}.`,
      `${token}.x`,
      "",
    ]) {
      expect(verificar(SECRETO, malo, "confirmar", AHORA)).toBeNull();
    }
    expect(verificar(SECRETO, token, "editar", AHORA)).toBeNull();
    expect(verificar(`${SECRETO}x`, token, "confirmar", AHORA)).toBeNull();
  });

  it("confirmar vence en 48 h; editar y pausar en 30 días", () => {
    for (const [proposito, dias] of [
      ["confirmar", 2],
      ["editar", 30],
      ["pausar", 30],
    ] as const) {
      const t = firmar(SECRETO, proposito, "a", AHORA, 1);
      expect(verificar(SECRETO, t, proposito, en(dias))).not.toBeNull();
      expect(verificar(SECRETO, t, proposito, en(dias + 0.001))).toBeNull();
    }
  });

  it("ver la bandeja, la baja y ¿Te sirve? no vencen", () => {
    for (const proposito of ["ver", "baja", "responder"] as const) {
      const t = firmar(SECRETO, proposito, "a", AHORA);
      expect(verificar(SECRETO, t, proposito, en(3650))).not.toBeNull();
    }
  });
});

describe("huellaDeIp", () => {
  const h = (ip: string) => huellaDeIp(SECRETO, ip);

  it("IPv6 cuenta por /64; IPv4, entera", () => {
    expect(h("2001:db8:1:2::1")).toBe(h("2001:0db8:0001:0002:ffff:1:2:3"));
    expect(h("2001:db8:1:2::1")).not.toBe(h("2001:db8:1:3::1"));
    expect(h("2001:db8::1")).toBe(h("2001:db8:0:0:9::"));
    expect(h("::ffff:203.0.113.7")).toBe(h("203.0.113.7"));
    expect(h("203.0.113.7")).not.toBe(h("203.0.113.8"));
  });
});
