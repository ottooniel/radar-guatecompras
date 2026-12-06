import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cerrarPool } from "@/lib/db";
import { crearBaseConFixture } from "../../../../../test/base-fixture";
import { GET } from "./route";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar la API");
}

async function pedir(consulta: string) {
  const respuesta = await GET(
    new Request(`http://localhost/api/compras-cercanas${consulta}`),
  );
  return { status: respuesta.status, json: await respuesta.json() };
}

describe.skipIf(databaseUrl === undefined)("GET /api/compras-cercanas", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = await crearBaseConFixture(
      databaseUrl!,
      "radar_api_cercanas_test",
    );
  }, 120_000);

  afterAll(async () => {
    await cerrarPool();
    process.env.DATABASE_URL = databaseUrl;
  });

  it("con unidad: el grupo de CAMIP 3 Zunil", async () => {
    const { status, json } = await pedir("?unidad=52-154&ventana=7");
    expect(status).toBe(200);
    expect(json).toMatchObject({
      ventana: 7,
      total: 1,
      mostrados: 1,
      aviso: null,
    });
    expect(json.grupos[0]).toMatchObject({ n: 6, sumaGtq: "533836.80" });
  });

  it("con nog: sus grupos; sin grupo, lista vacía", async () => {
    expect((await pedir("?nog=32190808")).json.grupos).toHaveLength(2);
    expect((await pedir("?nog=31219187")).json.grupos).toEqual([]);
  });

  it("filtros inválidos: 400 legible", async () => {
    expect(await pedir("?ventana=3")).toEqual({
      status: 400,
      json: {
        error: "Las compras cercanas se ven del mismo día o de hasta 7 días",
      },
    });
    expect((await pedir("?nog=abc")).status).toBe(400);
  });
});
