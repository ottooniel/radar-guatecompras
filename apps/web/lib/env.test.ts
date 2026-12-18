import { vi, describe, expect, it } from "vitest";
import {
  correoDeContacto,
  leerEntorno,
  leerSitioUrl,
  urlCanonica,
} from "./env";

it("acepta una cadena de Postgres y le quita espacios", () => {
  expect(
    leerEntorno({ DATABASE_URL: "  postgres://radar:radar@localhost/radar " }),
  ).toEqual({ DATABASE_URL: "postgres://radar:radar@localhost/radar" });
  expect(
    leerEntorno({ DATABASE_URL: "postgresql://u:p@h:6543/db" }).DATABASE_URL,
  ).toBe("postgresql://u:p@h:6543/db");
});

it("explica qué falta sin repetir el valor", () => {
  expect(() => leerEntorno({})).toThrow(/Falta DATABASE_URL/);
  expect(() => leerEntorno({ DATABASE_URL: "   " })).toThrow(
    /Falta DATABASE_URL/,
  );
  const secreta = "mysql://usuario:clave-secreta@host/db";
  let mensaje = "";
  try {
    leerEntorno({ DATABASE_URL: secreta });
  } catch (error) {
    mensaje = (error as Error).message;
  }
  expect(mensaje).toMatch(/debe empezar con postgres/);
  expect(mensaje).not.toContain("clave-secreta");
});

describe("SITIO_URL y urlCanonica", () => {
  const malo = new Headers({ host: "malo.example" });

  it("en producción usa SITIO_URL aunque el Host sea otro", () => {
    const fuente = {
      VERCEL_ENV: "production",
      SITIO_URL: "https://radar.example",
    };
    expect(urlCanonica("/oportunidades/32366973", malo, fuente)).toBe(
      "https://radar.example/oportunidades/32366973",
    );
    expect(
      urlCanonica("/analisis", "https://malo.example/proceso/1", fuente),
    ).toBe("https://radar.example/analisis");
  });

  it("en producción falta SITIO_URL: error claro al usarla", () => {
    expect(() => urlCanonica("/", malo, { VERCEL_ENV: "production" })).toThrow(
      /Falta SITIO_URL/,
    );
  });

  it("en producción exige https y sin ruta", () => {
    for (const SITIO_URL of [
      "http://radar.example",
      "https://radar.example/app",
      "https://radar.example/?a=1",
      "radar.example",
    ]) {
      expect(() =>
        leerSitioUrl({ VERCEL_ENV: "production", SITIO_URL }),
      ).toThrow(/SITIO_URL debe ser/);
    }
  });

  it("fuera de producción: SITIO_URL si existe, si no la petición", () => {
    expect(
      urlCanonica("/x", malo, { SITIO_URL: "http://localhost:3000" }),
    ).toBe("http://localhost:3000/x");
    expect(urlCanonica("/x", malo, { VERCEL_ENV: "preview" })).toBe(
      "https://malo.example/x",
    );
    expect(urlCanonica("/x", new Headers({ host: "localhost:3000" }), {})).toBe(
      "http://localhost:3000/x",
    );
    expect(
      urlCanonica("/x", new Headers({ host: "malo.example/<script>" }), {}),
    ).toBeNull();
  });
});

describe("correoDeContacto", () => {
  it("usa CONTACTO_CORREO si está", () => {
    expect(
      correoDeContacto({
        CONTACTO_CORREO: "hola@radar.example",
        ALERTAS_REMITENTE: "Radar <alertas@radar.example>",
      }),
    ).toBe("hola@radar.example");
  });

  it("si falta, toma la dirección del remitente", () => {
    expect(
      correoDeContacto({ ALERTAS_REMITENTE: "Radar <avisos@radar.example>" }),
    ).toBe("avisos@radar.example");
    expect(correoDeContacto({ ALERTAS_REMITENTE: "solo@radar.example" })).toBe(
      "solo@radar.example",
    );
  });

  it("sin nada, la del remitente por omisión", () => {
    expect(correoDeContacto({})).toBe("alertas@radarguatecompras.com");
  });

  it("si CONTACTO_CORREO no es un correo, usa el remitente y lo avisa sin el valor", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(
        correoDeContacto({
          CONTACTO_CORREO: "no es un correo",
          ALERTAS_REMITENTE: "Radar <avisos@radar.example>",
        }),
      ).toBe("avisos@radar.example");
      expect(
        correoDeContacto({ CONTACTO_CORREO: "Radar <hola@radar.example>" }),
      ).toBe("alertas@radarguatecompras.com");
      const secreto = "clave-que-no-es-correo";
      correoDeContacto({ CONTACTO_CORREO: secreto });
      expect(error).toHaveBeenCalledTimes(3);
      expect(String(error.mock.calls[2]?.[0])).toMatch(/CONTACTO_CORREO/);
      expect(JSON.stringify(error.mock.calls)).not.toContain(secreto);
    } finally {
      error.mockRestore();
    }
  });
});
