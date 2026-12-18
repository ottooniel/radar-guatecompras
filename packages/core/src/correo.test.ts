import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { correoDeConfirmacion, envioArchivo, envioResend } from "./correo";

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

describe("envioArchivo: el comentario", () => {
  it("el asunto y el correo no lo pueden cerrar", async () => {
    const dir = await mkdtemp(join(tmpdir(), "radar-correo-"));
    const consola = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await envioArchivo(dir)([
        {
          para: "-->@example.com",
          asunto: "a --> <img onerror=alert(1)>",
          html: "<p>cuerpo</p>",
          texto: "cuerpo",
          referencia: "ref",
        },
      ]);
      const archivo = await readFile(join(dir, "ref.html"), "utf8");
      expect(archivo).not.toContain("<img");
      expect(archivo.indexOf("-->")).toBe(archivo.indexOf("-->\n<p>cuerpo"));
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

  it("diaria: cada mañana, lo nuevo", () => {
    for (const parte of de("diaria")) {
      expect(parte).toContain(
        "Cada mañana te mandamos las compras abiertas que todavía no te habíamos enviado, solo si hay.",
      );
    }
  });

  it("enlaza a Privacidad en el mismo sitio", () => {
    const [html, texto] = de("diaria");
    expect(html).toContain('href="https://radar.example/privacidad"');
    expect(texto).toContain(
      "Qué hacemos con tu correo: https://radar.example/privacidad",
    );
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

describe("envioResend: el lote es todo o nada", () => {
  const correos = ["a", "malo", "c"].map((x) => ({
    para: `${x}@example.com`,
    asunto: "a",
    html: "h",
    texto: "t",
    referencia: x,
  }));
  const resend = (estado: number) =>
    vi.fn<typeof fetch>((_url, init) => {
      const lote = JSON.parse(init!.body as string) as { to: string[] }[];
      return Promise.resolve(
        lote.some((c) => c.to[0] === "malo@example.com")
          ? new Response("{}", { status: estado })
          : Response.json({ data: lote.map((_, i) => ({ id: `id-${i}` })) }),
      );
    });

  it("si lo rechaza por uno, manda uno por uno con claves distintas", async () => {
    const pedir = resend(422);
    const salida = await envioResend({ llave: "k", remitente: "r", pedir })(
      correos,
      "clave",
    );
    expect(salida.map((s) => s.estado)).toEqual([
      "enviado",
      "fallido",
      "enviado",
    ]);
    const claves = pedir.mock.calls.map(([, init]) =>
      new Headers(init!.headers).get("idempotency-key")!,
    );
    expect(claves[0]).toBe("clave");
    expect(new Set(claves).size).toBe(4);
  });

  const json = (cuerpo: object) => JSON.stringify(cuerpo);
  const validacion = (message: string) =>
    json({ name: "validation_error", message });
  it.each([
    [422, validacion("Invalid `to` field."), true],
    [400, validacion("Invalid to field"), true],
    [400, "Bad Request", undefined],
    [422, json({ message: "Invalid `to` field." }), undefined],
    [422, validacion("Invalid `tags` field."), undefined],
    [422, validacion("Invalid `from` field."), undefined],
    [400, validacion("API key is invalid"), undefined],
    [
      422,
      json({ name: "invalid_from_address", message: "Invalid `to` field." }),
      undefined,
    ],
  ])("%i %s: definitivo = %s", async (status, cuerpo, definitivo) => {
    const pedir = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(cuerpo, { status })),
    );
    const [salida] = await envioResend({ llave: "k", remitente: "r", pedir })([
      correos[0]!,
    ]);
    expect(salida).toMatchObject({ estado: "fallido", codigo: status });
    expect((salida as { definitivo?: boolean }).definitivo).toBe(definitivo);
  });

  it.each([409, 500, 429])("con un %i no separa el lote", async (estado) => {
    const pedir = resend(estado);
    const salida = await envioResend({
      llave: "k",
      remitente: "r",
      pedir,
      esperar: () => Promise.resolve(),
    })(correos, "clave");
    expect(salida.every((s) => s.estado === "fallido")).toBe(true);
    expect(pedir.mock.calls.length).toBeLessThanOrEqual(2);
  });
});
