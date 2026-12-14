import { describe, expect, it } from "vitest";
import {
  inicioDeCarga,
  leerConfigDeAlertas,
  saleEnRojo,
  sinCargaEsError,
} from "./alertas-config";

const LOCAL = "postgres://radar:radar@localhost:5432/radar";
const REMOTA = "postgres://x:y@db.example.com:5432/postgres";
const PRODUCCION = {
  ALERTAS_SECRETO: "x".repeat(40),
  SITIO_URL: "https://radar.example",
  RESEND_API_KEY: "llave",
};

describe("leerConfigDeAlertas", () => {
  it("en seco y local no pide secretos", () => {
    const config = leerConfigDeAlertas(
      ["--dry-run", "--fecha", "2026-11-28"],
      {},
      LOCAL,
    );
    expect(config).toMatchObject({ enSeco: true, resend: null });
    expect(config.ahora.toISOString()).toBe("2026-11-28T12:17:00.000Z");
  });

  it("--tras-etl se lee y por omisión es falso", () => {
    expect(leerConfigDeAlertas(["--dry-run"], {}, LOCAL).trasEtl).toBe(false);
    expect(
      leerConfigDeAlertas(["--dry-run", "--tras-etl"], {}, LOCAL).trasEtl,
    ).toBe(true);
  });

  it("--fecha no sirve para mandar en producción", () => {
    for (const [entorno, url] of [
      [PRODUCCION, REMOTA],
      [{ ...PRODUCCION, GITHUB_ACTIONS: "true" }, LOCAL],
    ] as const) {
      expect(() =>
        leerConfigDeAlertas(["--fecha", "2026-11-28"], entorno, url),
      ).toThrow("--fecha");
    }
  });

  it("para mandar en producción exige todo, sin sustitutos", () => {
    expect(() =>
      leerConfigDeAlertas([], { CORREO_PROVEEDOR: "archivo" }, REMOTA),
    ).toThrow("Falta ALERTAS_SECRETO");
    for (const falta of ["SITIO_URL", "RESEND_API_KEY"] as const) {
      expect(() =>
        leerConfigDeAlertas([], { ...PRODUCCION, [falta]: "" }, REMOTA),
      ).toThrow(`Falta ${falta}`);
    }
    expect(() =>
      leerConfigDeAlertas(
        [],
        { ...PRODUCCION, SITIO_URL: "http://radar.example" },
        REMOTA,
      ),
    ).toThrow("https");
    expect(
      leerConfigDeAlertas(
        ["--solo-correo", " Otto@Example.com "],
        PRODUCCION,
        REMOTA,
      ),
    ).toMatchObject({
      soloCorreo: "otto@example.com",
      topeDiario: 90,
      resend: { llave: "llave" },
    });
  });

  it("la carga de hoy cuenta desde las 08:00 UTC", () => {
    expect(
      inicioDeCarga(new Date("2026-11-28T06:17:00-06:00")).toISOString(),
    ).toBe("2026-11-28T08:00:00.000Z");
  });
});

describe("saleEnRojo", () => {
  const limpio = {
    revisadas: 1,
    correos: 1,
    compras: 1,
    fallidos: 0,
    rechazadas: 3,
    bajasDetenidas: false,
    errores: 0,
    tope: false,
    sinMandar: 0,
    sinTiempo: false,
  };

  it("en rojo si se detuvieron las bajas automáticas", () => {
    expect(saleEnRojo(limpio)).toBe(false);
    expect(saleEnRojo({ ...limpio, bajasDetenidas: true })).toBe(true);
  });
});

describe("sinCargaEsError", () => {
  it("en rojo desde las 08:00 UTC salvo tras un ETL que no cargó", () => {
    const tarde = new Date("2026-12-14T12:17:00Z");
    expect(sinCargaEsError(tarde, false)).toBe(true);
    expect(sinCargaEsError(tarde, true)).toBe(false);
    expect(sinCargaEsError(new Date("2026-12-14T08:00:00Z"), false)).toBe(true);
  });

  it("un cron atrasado antes de las 08:00 UTC no es error", () => {
    // Alertas #8: el respaldo de las 18:17 UTC del 13 corrió el 14 a las 07:48.
    expect(sinCargaEsError(new Date("2026-12-14T07:48:52Z"), false)).toBe(
      false,
    );
  });
});
