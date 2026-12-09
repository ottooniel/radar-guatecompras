import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cerrarPool } from "@/lib/db";
import { CACHE_PUBLICO } from "@/lib/http";
import { crearBaseConFixture } from "../../../../../../test/base-fixture";
import { GET } from "./route";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar las sugerencias");
}

describe("GET /analisis/sugerencias", () => {
  beforeAll(async () => {
    if (databaseUrl === undefined) {
      return;
    }
    process.env.DATABASE_URL = await crearBaseConFixture(
      databaseUrl,
      "radar_sugerencias_test",
    );
  }, 120_000);

  afterAll(async () => {
    await cerrarPool();
    if (databaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = databaseUrl;
    }
  });

  it("campo inválido: 400 sin caché", async () => {
    const respuesta = await GET(
      new Request("http://localhost/analisis/sugerencias?campo=otro"),
    );
    expect(respuesta.status).toBe(400);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");
    expect(await respuesta.json()).toEqual({
      error: "campo debe ser entidad, unidad o proveedor",
    });
  });

  it.skipIf(databaseUrl === undefined)(
    "el contrato es una lista de valor y nombre",
    async () => {
      const respuesta = await GET(
        new Request(
          "http://localhost/analisis/sugerencias?campo=entidad&q=igss",
        ),
      );
      expect(respuesta.status).toBe(200);
      expect(respuesta.headers.get("cache-control")).toBe(CACHE_PUBLICO);
      const json = (await respuesta.json()) as {
        valor: string;
        nombre: string;
      }[];
      expect(json.length).toBeGreaterThan(0);
      for (const item of json) {
        expect(Object.keys(item).sort()).toEqual(["nombre", "valor"]);
      }
      expect(json).toContainEqual({
        valor: "2342855",
        nombre: "Instituto Guatemalteco de Seguridad Social -IGSS-",
      });
    },
  );
});
