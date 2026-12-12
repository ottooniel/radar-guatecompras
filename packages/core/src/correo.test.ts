import { describe, expect, it } from "vitest";
import { correoDeConfirmacion } from "./correo";

describe("correoDeConfirmacion", () => {
  const de = (frecuencia: "diaria" | "semanal") => {
    const { html, texto } = correoDeConfirmacion({
      enlace: "https://radar.example/c",
      resumen: "cloro · Guatemala",
      frecuencia,
    });
    expect(html + texto).not.toMatch(/antes de que/);
    return [html, texto];
  };

  it("diaria: cada mañana, lo del día anterior", () => {
    for (const parte of de("diaria")) {
      expect(parte).toContain(
        "Cada mañana te mandamos las compras publicadas el día anterior, solo si hay nuevas.",
      );
    }
  });

  it("semanal: cada lunes, lo de la semana", () => {
    for (const parte of de("semanal")) {
      expect(parte).toContain(
        "Cada lunes te mandamos las compras publicadas en la semana.",
      );
      expect(parte).not.toContain("Cada mañana");
    }
  });
});
