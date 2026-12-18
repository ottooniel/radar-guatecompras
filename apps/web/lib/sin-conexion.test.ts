import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { describe, expect, it } from "vitest";
import {
  esAccionDesconocida,
  esFallo,
  esFalloDeRed,
  mensajeDeFallo,
  RADAR_ACTUALIZADO,
  SIN_CONEXION,
  sinCaerse,
} from "./sin-conexion";

describe("mensajeDeFallo", () => {
  it("tras un despliegue pide recargar, aunque haya red", () => {
    const error = new UnrecognizedActionError(
      'Server Action "x" was not found',
    );
    expect(mensajeDeFallo(error, "guardar", true)).toBe(RADAR_ACTUALIZADO);
  });

  it("sin red en el navegador habla de la conexión", () => {
    const error = new Error("cualquiera");
    expect(mensajeDeFallo(error, "guardar", false)).toBe(SIN_CONEXION);
    expect(mensajeDeFallo(error, "guardar", true)).toBe(
      "No pudimos guardar. Inténtalo en un momento.",
    );
  });

  it("con cualquier otro error dice qué no se pudo hacer", () => {
    expect(mensajeDeFallo(new Error("500"), "mandar el enlace", true)).toBe(
      "No pudimos mandar el enlace. Inténtalo en un momento.",
    );
  });
});

describe("sinCaerse", () => {
  it("devuelve el resultado si la acción responde", async () => {
    const r = await sinCaerse(async () => ({ ok: true }), "guardar");
    expect(esFallo(r)).toBe(false);
  });

  it("devuelve el aviso si la acción rechaza", async () => {
    const r = await sinCaerse(async () => {
      throw new Error("500");
    }, "cambiar los enlaces");
    expect(esFallo(r) && r.fallo).toBe(
      "No pudimos cambiar los enlaces. Inténtalo en un momento.",
    );
  });
});

describe("esAccionDesconocida", () => {
  it("la reconoce aunque la función de Next cambie o falte", () => {
    const error = new UnrecognizedActionError(
      'Server Action "x" was not found',
    );
    expect(esAccionDesconocida(error, () => false)).toBe(true);
    expect(esAccionDesconocida(error, undefined)).toBe(true);
    expect(
      esAccionDesconocida(
        new Error('Server Action "abc" was not found on the server.'),
        undefined,
      ),
    ).toBe(true);
    expect(esAccionDesconocida(new Error("500"), undefined)).toBe(false);
  });
});

describe("esFalloDeRed", () => {
  it("Chrome, Safari y Firefox", () => {
    for (const texto of [
      "Failed to fetch",
      "Load failed",
      "NetworkError when attempting to fetch resource.",
    ]) {
      expect(esFalloDeRed(new TypeError(texto))).toBe(true);
      expect(mensajeDeFallo(new TypeError(texto), "guardar", true)).toBe(
        SIN_CONEXION,
      );
    }
    expect(esFalloDeRed(new TypeError("x is not a function"))).toBe(false);
  });
});
