import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import {
  listarOpciones,
  SQL_FICHA,
  SQL_LISTADO,
  vaciarCacheOpciones,
} from "./consultas";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar la portada");
}

const SIN_FILTROS = [null, null, null, null, null, null, null, false];

describe.skipIf(databaseUrl === undefined)("portada sin filtros", () => {
  let pool: Pool;

  beforeAll(async () => {
    const url = await crearBaseConFixture(databaseUrl!, "radar_portada_test");
    pool = new Pool({ connectionString: url });
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
  });

  it("las listas de filtros son las mismas que con SELECT DISTINCT", async () => {
    vaciarCacheOpciones();
    const opciones = await listarOpciones(pool);
    const columnas = {
      departamentos: "department",
      estados: "status_detail",
      modalidades: "method_detail",
      categorias: "category",
    } as const;
    for (const [clave, columna] of Object.entries(columnas)) {
      const esperado = await pool.query<{ valor: string }>(
        `SELECT DISTINCT ${columna} AS valor FROM tenders
         WHERE ${columna} IS NOT NULL AND btrim(${columna}) <> ''
         ORDER BY 1`,
      );
      expect(opciones[clave as keyof typeof columnas]).toEqual(
        esperado.rows.map((fila) => fila.valor),
      );
    }
    expect(opciones.departamentos.length).toBeGreaterThan(0);
  });

  it("el listado sin filtros lee el índice de fecha, no toda la tabla", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // Con 200 filas el planificador prefiere recorrer la tabla; se apaga
      // solo para comprobar que el índice sirve a este ORDER BY.
      await client.query("SET LOCAL enable_seqscan = off");
      const plan = await client.query<{ "QUERY PLAN": string }>(
        `EXPLAIN ${SQL_LISTADO}`,
        [...SIN_FILTROS, 20, 0],
      );
      const texto = plan.rows.map((fila) => fila["QUERY PLAN"]).join("\n");
      expect(texto).toContain("tenders_pub_nog_idx");
      expect(texto).not.toMatch(/Sort Key: t\.date_published/);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("la proporción de compras directas de la ficha lee solo el índice", async () => {
    const { rows } = await pool.query<{ nog: string }>(
      `SELECT nog::text AS nog FROM tenders
       WHERE buyer_nit IS NOT NULL ORDER BY nog LIMIT 1`,
    );
    const nog = rows[0]?.nog;
    expect(nog).toBeDefined();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // Con 200 filas el planificador prefiere otros caminos; se apagan solo
      // para comprobar que el índice cubre el conteo por comprador.
      await client.query("SET LOCAL enable_seqscan = off");
      await client.query("SET LOCAL enable_bitmapscan = off");
      const plan = await client.query<{ "QUERY PLAN": string }>(
        `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF) ${SQL_FICHA}`,
        [nog],
      );
      const texto = plan.rows.map((fila) => fila["QUERY PLAN"]).join("\n");
      expect(texto).toMatch(
        /Index Only Scan using tenders_buyer_modalidad_idx on tenders b/,
      );
      // La carga deja la tabla pasada por vacuum: el conteo no vuelve a la
      // tabla aunque las filas se acaben de escribir.
      const nodo = texto.split(
        "Index Only Scan using tenders_buyer_modalidad_idx on tenders b",
      )[1];
      expect(nodo).toMatch(/^[^\n]*\n\s+Index Cond:[^\n]*\n\s+Heap Fetches: 0/);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});
