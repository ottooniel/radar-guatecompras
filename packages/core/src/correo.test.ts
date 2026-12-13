import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { correoDeConfirmacion, envioArchivo } from "./correo";

describe("envioArchivo", () => {
  it("imprime la ruta, nunca el enlace con su token", async () => {
    const dir = await mkdtemp(join(tmpdir(), "radar-correo-"));
    const consola = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await envioArchivo(dir)([
        {
          para: "a@example.com",
          referencia: "ref",
          ...correoDeConfirmacion({
            enlace: "https://radar.example/c?t=secreto",
            resumen: "cloro",
            frecuencia: "diaria",
          }),
        },
      ]);
      const impreso = consola.mock.calls.flat().join(" ");
      expect(impreso).toContain(join(dir, "ref.html"));
      expect(impreso).not.toMatch(/https?:|secreto/);
    } finally {
      consola.mockRestore();
      await rm(dir, { recursive: true, force: true });
    }
  });
});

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
