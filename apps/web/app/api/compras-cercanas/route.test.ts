import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cerrarPool, obtenerPool } from "@/lib/db";
import { CACHE_PUBLICO } from "@/lib/http";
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
    const respuesta = await GET(
      new Request(
        "http://localhost/api/compras-cercanas?unidad=52-154&ventana=7",
      ),
    );
    expect(respuesta.headers.get("cache-control")).toBe(CACHE_PUBLICO);
    const { status, json } = {
      status: respuesta.status,
      json: await respuesta.json(),
    };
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
    const mal = await GET(
      new Request("http://localhost/api/compras-cercanas?ventana=3"),
    );
    expect(mal.headers.get("cache-control")).toBe("no-store");
    expect(await pedir("?ventana=3")).toEqual({
      status: 400,
      json: {
        error: "Las compras cercanas se ven del mismo día o de hasta 7 días",
      },
    });
    const nog = await GET(
      new Request("http://localhost/api/compras-cercanas?nog=abc"),
    );
    expect(nog.status).toBe(400);
    expect(nog.headers.get("cache-control")).toBe("no-store");
  });

  it("aviso: con 50,000 compras el CSV trae todos los grupos; con 50,001, no", async () => {
    // Repite las 10 compras del mismo día hasta el tope del CSV.
    try {
      await obtenerPool().query(
        `INSERT INTO compras_cercanas
       SELECT ventana, grupo || '-copia' || i, nog, supplier_id, unit_gcuc,
         buyer_nit, codigo_igss, department, categoria_aprox, fecha, monto
       FROM compras_cercanas, generate_series(1, 4999) AS i
       WHERE ventana = 0`,
      );
      const justo = (await pedir("?pagina=50")).json;
      expect(justo).toMatchObject({ total: 15_000, mostrados: 500 });
      expect(justo.aviso).toBe(
        "Mostrando 500 de 15,000 grupos, ordenados por suma. El CSV los trae todos.",
      );

      await obtenerPool().query(
        `INSERT INTO compras_cercanas
       SELECT ventana, grupo || '-copia0', nog, supplier_id, unit_gcuc,
         buyer_nit, codigo_igss, department, categoria_aprox, fecha, monto
       FROM compras_cercanas WHERE ventana = 0 LIMIT 1`,
      );
      const pasado = (await pedir("?pagina=50")).json;
      expect(pasado.aviso).toBe(
        "Mostrando 500 de 15,001 grupos, ordenados por suma. El CSV trae las primeras 50,000 compras de 50,001. Agrega filtros para bajar el resto.",
      );
      // La respuesta no cambia de forma.
      expect(Object.keys(pasado).sort()).toEqual([
        "aviso",
        "grupos",
        "mostrados",
        "total",
        "ventana",
      ]);
    } finally {
      await obtenerPool().query(
        "DELETE FROM compras_cercanas WHERE grupo LIKE '%-copia%'",
      );
    }
  }, 60_000);
});
