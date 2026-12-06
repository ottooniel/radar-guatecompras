import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cerrarPool } from "@/lib/db";
import { CACHE_PUBLICO } from "@/lib/http";
import { crearBaseConFixture } from "../../../../../../test/base-fixture";
import { GET } from "./route";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar la API");
}

describe.skipIf(databaseUrl === undefined)("GET /api/tenders/[nog]", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = await crearBaseConFixture(
      databaseUrl!,
      "radar_api_test",
    );
  }, 120_000);

  afterAll(async () => {
    await cerrarPool();
    process.env.DATABASE_URL = databaseUrl;
  });

  it.each([
    ["29921414", "deducido"],
    ["25454005", "vigente"],
    ["32451350", "no_aplica"],
    ["32321368", "sin_dato"],
  ])("NOG %s responde cierre_estado %s", async (nog, estado) => {
    const respuesta = await GET(
      new Request(`http://localhost/api/tenders/${nog}`),
      { params: Promise.resolve({ nog }) },
    );
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("cache-control")).toBe(CACHE_PUBLICO);
    const cuerpo = (await respuesta.json()) as Record<string, unknown>;
    expect(cuerpo.cierre_estado).toBe(estado);
    if (estado === "deducido") {
      expect(cuerpo.cierre_ofertas).toMatch(/^2026-11-12T15:19:/);
    } else {
      expect(cuerpo.cierre_ofertas).toBeNull();
    }
    expect(cuerpo).not.toHaveProperty("fecha_cierre");
    expect(cuerpo).not.toHaveProperty("fecha_cierre_publicada");
  });

  it("un NOG que no es entero responde 400 sin caché", async () => {
    const respuesta = await GET(
      new Request("http://localhost/api/tenders/abc"),
      {
        params: Promise.resolve({ nog: "abc" }),
      },
    );
    expect(respuesta.status).toBe(400);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");
  });
});
