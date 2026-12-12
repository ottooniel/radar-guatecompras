import { describe, expect, it } from "vitest";
import { firmar, verificar } from "./tokens";

const SECRETO = "secreto-de-prueba-de-mas-de-32-caracteres";
const AHORA = new Date("2026-11-24T12:00:00-06:00");
const VENCE = new Date("2026-11-26T12:00:00-06:00");
const token = firmar(SECRETO, "confirmar", "id-1", VENCE);

describe("tokens firmados", () => {
  it("la firma válida pasa", () => {
    expect(verificar(SECRETO, token, "confirmar", AHORA)).toBe("id-1");
    expect(verificar(SECRETO, firmar(SECRETO, "ver", "a"), "ver", AHORA)).toBe(
      "a",
    );
  });

  it("alterado, vencido, con otro propósito o con otro secreto falla", () => {
    const [datos, firma] = token.split(".") as [string, string];
    const otroId = Buffer.from(`confirmar|id-2|${VENCE.getTime()}`).toString(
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
    const tarde = new Date(VENCE.getTime() + 1);
    expect(verificar(SECRETO, token, "confirmar", tarde)).toBeNull();
    expect(verificar(SECRETO, token, "editar", AHORA)).toBeNull();
    expect(verificar(`${SECRETO}x`, token, "confirmar", AHORA)).toBeNull();
  });
});
