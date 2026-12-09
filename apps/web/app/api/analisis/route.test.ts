import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  SQL_GRUPOS,
  leerAnalisis,
  valores,
} from "@radar-guatecompras/core/analisis";
import { MODALIDAD_COMPRA_DIRECTA } from "@radar-guatecompras/core/modalidades";
import { cerrarPool } from "@/lib/db";
import { CACHE_PUBLICO } from "@/lib/http";
import { NOTA_ANALISIS } from "@/lib/json-api";
import { crearBaseConFixture } from "../../../../../test/base-fixture";
import { GET } from "./route";

const databaseUrl = process.env.DATABASE_URL;
const SITIO = "http://localhost:3000";

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar la API");
}

async function pedir(consulta: string) {
  const respuesta = await GET(
    new Request(`http://localhost:3000/api/analisis${consulta}`),
  );
  return {
    status: respuesta.status,
    cache: respuesta.headers.get("cache-control"),
    json: await respuesta.json(),
  };
}

describe("parámetros de /api/analisis", () => {
  it("un filtro inválido responde 400", async () => {
    const { status, cache, json } = await pedir("?codigo_igss=abc");
    expect(status).toBe(400);
    expect(cache).toBe("no-store");
    expect(json).toEqual({
      error: "El código IGSS va en números, como 10403",
    });
  });

  it("la pestaña cercanas remite a su endpoint", async () => {
    const { status, json } = await pedir("?pestana=cercanas");
    expect(status).toBe(400);
    expect(json.error).toMatch(/\/api\/compras-cercanas/);
  });
});

describe.skipIf(databaseUrl === undefined)(
  "GET /api/analisis con el fixture real",
  () => {
    const entorno = {
      DATABASE_URL: process.env.DATABASE_URL,
      SITIO_URL: process.env.SITIO_URL,
    };

    beforeAll(async () => {
      process.env.DATABASE_URL = await crearBaseConFixture(
        databaseUrl!,
        "radar_api_analisis_test",
      );
      process.env.SITIO_URL = SITIO;
    }, 120_000);

    afterAll(async () => {
      await cerrarPool();
      process.env.DATABASE_URL = entorno.DATABASE_URL;
      process.env.SITIO_URL = entorno.SITIO_URL;
    });

    it("CAMIP 3 Zunil aparece en la pestaña proveedor con sus filtros", async () => {
      const { status, cache, json } = await pedir(
        "?entidad=2342855&unidad=52-154&proveedor=GT-NIT-735442&codigo_igss=10578&pestana=proveedor",
      );
      expect(status).toBe(200);
      expect(cache).toBe(CACHE_PUBLICO);
      expect(json.filtros).toEqual({
        q: null,
        entidad: "2342855",
        unidad: "52-154",
        modalidad: null,
        rubro: null,
        departamento: null,
        proveedor: "GT-NIT-735442",
        codigo_igss: "10578",
        desde: null,
        hasta: null,
        pestana: "proveedor",
        pagina: 1,
      });
      expect(json.nota).toBe(NOTA_ANALISIS);
      expect(json.aviso).toBeNull();
      expect(json.resumen.n).toBe(6);
      expect(json.grupos).toEqual([
        expect.objectContaining({
          clave: "GT-NIT-735442",
          n: 6,
        }),
      ]);
      expect(json.grupos[0].nombre).toEqual(expect.any(String));
      expect(json.resumen.dias.n).toBeGreaterThanOrEqual(5);
      expect(json.resumen.dias.mediana).toEqual(expect.any(Number));
    });

    it("una modalidad que no está cargada responde 400", async () => {
      const mala = await pedir("?modalidad=No+es+una+modalidad");
      expect(mala.status).toBe(400);
      expect(mala.cache).toBe("no-store");
      expect(mala.json.error).toMatch(/no está en los meses cargados/);

      const buena = await pedir(
        `?modalidad=${encodeURIComponent(MODALIDAD_COMPRA_DIRECTA)}`,
      );
      expect(buena.status).toBe(200);
      expect(buena.json.filtros.modalidad).toBe(MODALIDAD_COMPRA_DIRECTA);
      expect(buena.json.resumen.n).toBeGreaterThan(0);
    });

    it("la página 2 no repite filas de la 1", async () => {
      const primera = await pedir("?pestana=procesos");
      const segunda = await pedir("?pestana=procesos&pagina=2");
      const nogs1 = primera.json.procesos.map((p: { nog: string }) => p.nog);
      const nogs2 = segunda.json.procesos.map((p: { nog: string }) => p.nog);
      expect(nogs1).toHaveLength(20);
      expect(nogs2.length).toBeGreaterThan(0);
      expect(nogs1.filter((nog: string) => nogs2.includes(nog))).toEqual([]);
      expect(nogs1.length + nogs2.length).toBe(primera.json.total);
      expect(primera.json.procesos[0].url_radar).toBe(
        `${SITIO}/analisis/proceso/${nogs1[0]}`,
      );
    });

    it("proveedor del IGSS no hace seq scan sobre tenders", async () => {
      const leido = leerAnalisis(
        new URLSearchParams("entidad=2342855&pestana=proveedor"),
      );
      expect(leido.ok).toBe(true);
      if (!leido.ok) {
        return;
      }
      const pool = new Pool({ connectionString: process.env.DATABASE_URL });
      try {
        const { rows } = await pool.query<{ "QUERY PLAN": string }>(
          `EXPLAIN (COSTS OFF) ${SQL_GRUPOS.proveedor}`,
          [...valores(leido.filtros), 20],
        );
        const plan = rows.map((fila) => fila["QUERY PLAN"]).join("\n");
        expect(plan).not.toMatch(/Seq Scan on tenders/);
        expect(plan).toMatch(/tenders_analisis_idx/);
      } finally {
        await pool.end();
      }
    });
  },
);
