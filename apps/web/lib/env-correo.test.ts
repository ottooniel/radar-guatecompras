import { describe, expect, it } from "vitest";
import { ipDeVisitante, leerCorreo } from "./env";

const SECRETO = "x".repeat(40);

describe("leerCorreo", () => {
  it("en local sin llave usa archivo", () => {
    expect(leerCorreo({})).toMatchObject({
      ok: true,
      config: { proveedor: "archivo", topeDiario: 90 },
    });
  });

  it("las confirmaciones usan como máximo un tercio del tope diario", () => {
    const tope = (fuente: Record<string, string>) => {
      const leido = leerCorreo(fuente);
      return leido.ok ? leido.config.topeConfirmaciones : null;
    };
    expect(tope({})).toBe(30);
    expect(tope({ CORREO_TOPE_CONFIRMACIONES: "50" })).toBe(30);
    expect(tope({ CORREO_TOPE_CONFIRMACIONES: "10" })).toBe(10);
    expect(tope({ CORREO_TOPE_DIARIO: "30" })).toBe(10);
  });

  it("sin secreto falla cerrado con resend o en producción", () => {
    for (const fuente of [
      { RESEND_API_KEY: "re_x" },
      { NODE_ENV: "production" },
      { NODE_ENV: "production", CORREO_PROVEEDOR: "archivo" },
    ]) {
      expect(leerCorreo(fuente)).toMatchObject({
        ok: false,
        detalle: "Falta ALERTAS_SECRETO",
      });
      expect(leerCorreo({ ...fuente, ALERTAS_SECRETO: SECRETO })).toMatchObject(
        { ok: true },
      );
    }
  });

  it("en una vista previa sin llave lo dice con amabilidad", () => {
    expect(leerCorreo({ VERCEL_ENV: "preview" })).toMatchObject({
      ok: false,
      mensaje: "Las alertas se crean en el sitio publicado.",
    });
  });

  it("en producción pide llave y secreto", () => {
    const base = { VERCEL_ENV: "production", RESEND_API_KEY: "re_x" };
    expect(leerCorreo(base)).toMatchObject({
      ok: false,
      detalle: "Falta ALERTAS_SECRETO",
    });
    expect(leerCorreo({ ...base, ALERTAS_SECRETO: "corto" })).toMatchObject({
      ok: false,
    });
    expect(leerCorreo({ ...base, ALERTAS_SECRETO: SECRETO })).toMatchObject({
      ok: true,
      config: { proveedor: "resend" },
    });
    expect(
      leerCorreo({
        ...base,
        ALERTAS_SECRETO: SECRETO,
        CORREO_PROVEEDOR: "archivo",
      }),
    ).toMatchObject({ ok: false });
  });
});

describe("ipDeVisitante", () => {
  const encabezados = new Headers({
    "x-real-ip": "203.0.113.1",
    "x-forwarded-for": "203.0.113.2, 10.0.0.1",
  });

  it("fuera de Vercel no cree en los encabezados", () => {
    expect(ipDeVisitante(encabezados, {})).toBe("127.0.0.1");
  });

  it("en Vercel: x-real-ip y, si falta, la primera de x-forwarded-for", () => {
    const vercel = { VERCEL: "1" };
    expect(ipDeVisitante(encabezados, vercel)).toBe("203.0.113.1");
    expect(
      ipDeVisitante(
        new Headers({ "x-forwarded-for": "203.0.113.2, 10.0.0.1" }),
        vercel,
      ),
    ).toBe("203.0.113.2");
    expect(ipDeVisitante(new Headers(), vercel)).toBeNull();
  });
});
