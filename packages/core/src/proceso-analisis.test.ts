import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { enSerie } from "../../../test/en-serie";
import { readFileSync } from "node:fs";
import { MAX_MISMO_PRODUCTO, obtenerProcesoAnalisis } from "./proceso-analisis";
import { codigoIgss } from "./producto-igss";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar el proceso");
}

describe.skipIf(databaseUrl === undefined)(
  "proceso para análisis con el fixture real",
  () => {
    let pool: Pool;

    beforeAll(async () => {
      const url = await crearBaseConFixture(
        databaseUrl!,
        "radar_proceso_analisis_test",
      );
      pool = new Pool({ connectionString: url });
    }, 120_000);

    afterAll(async () => {
      await pool?.end();
    });

    const obtener = async (nog: string) => {
      const proceso = await obtenerProcesoAnalisis(pool, nog);
      if (proceso === null) {
        throw new Error(`Falta el NOG ${nog}`);
      }
      return proceso;
    };

    /** Cambios dentro de una transacción que se deshace. */
    async function cambiando(
      sql: string,
      prueba: (db: Pool) => Promise<void>,
    ): Promise<void> {
      const client: PoolClient = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await prueba(enSerie<Pool>(client));
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
    }

    it("NOG inexistente: null", async () => {
      expect(await obtenerProcesoAnalisis(pool, "1")).toBeNull();
    });

    it("29921414: 5 ofertas por precio, la adjudicada marcada", async () => {
      const proceso = await obtener("29921414");
      expect(proceso.ficha).toMatchObject({
        nOfertas: 5,
        ofertaMinGtq: "13200.00",
        ofertaMaxGtq: "84000.00",
        diasAbierta: 2,
        diasEvaluacion: 5,
      });
      expect(proceso.lotes).toBe(false);
      expect(proceso.montoAdjudicadoGtq).toBe("84000.00");
      expect(
        proceso.ofertas.map((o) => [o.posicion, o.montoGtq, o.resultado]),
      ).toEqual([
        [1, "13200.00", "No adjudicada"],
        [2, "15000.00", "No adjudicada"],
        [3, "16800.00", "No adjudicada"],
        [4, "43200.00", "No adjudicada"],
        [5, "84000.00", "Adjudicada"],
      ]);
      expect(proceso.ofertas.every((o) => o.moneda === "GTQ")).toBe(true);
      expect(proceso.ofertas.every((o) => o.oferentes.length === 1)).toBe(true);
      expect(proceso.codigoIgss).toBeNull();
      expect(proceso.mismoProducto).toBeNull();
    });

    it("sin ofertas publicadas no rompe", async () => {
      // Desierto, sin ofertas ni adjudicaciones.
      const proceso = await obtener("32390556");
      expect(proceso.ofertas).toEqual([]);
      expect(proceso.adjudicaciones).toEqual([]);
      expect(proceso.montoAdjudicadoGtq).toBeNull();
      expect(proceso.lotes).toBe(false);
    });

    it("varias adjudicaciones: bandera de lotes", async () => {
      const proceso = await obtener("32555628");
      expect(proceso.lotes).toBe(true);
      expect(proceso.adjudicaciones).toHaveLength(3);
      expect(proceso.montoAdjudicadoGtq).toBe("2398.30");
      // Por monto y no por texto: 217.80 < 771.00 < 1409.50.
      expect(proceso.ofertas.map((o) => [o.posicion, o.montoGtq])).toEqual([
        [1, "217.80"],
        [2, "771.00"],
        [3, "1409.50"],
      ]);
      expect(proceso.ofertas.map((o) => o.resultado)).toEqual([
        "Adjudicada",
        "Adjudicada",
        "Adjudicada",
      ]);
    });

    it("sin adjudicación: las ofertas quedan «Sin adjudicar»", async () => {
      // CANAGLIFLOZINA, en Evaluación con 2 ofertas.
      const proceso = await obtener("31940706");
      expect(proceso.ofertas).toHaveLength(2);
      expect(new Set(proceso.ofertas.map((o) => o.resultado))).toEqual(
        new Set(["Sin adjudicar"]),
      );
      expect(proceso.solicitud).toEqual({
        palabra: "Solicitud",
        numero: "4394/2026",
      });
    });

    it("parecidos y mismo producto con código IGSS", async () => {
      // LIRAGLUTIDE, código 10578: seis NOG adjudicados en el fixture.
      const proceso = await obtener("32132468");
      expect(proceso.codigoIgss).toBe("10578");
      expect(proceso.meses).toBe(1);
      // Los otros 5 NOG del código son de la misma unidad: no cuentan.
      expect(proceso.mismoProducto).toEqual({ total: 0, lista: [] });
      const { rows } = await pool.query<{ n: number }>(`
        SELECT count(*)::int AS n FROM tenders AS o
        WHERE o.buyer_nit = '2342855'
          AND o.method_detail LIKE 'Compra Directa con Oferta%'
          AND o.categoria_aprox = 'Salud e insumos hospitalarios'
          AND o.nog <> 32132468
          AND EXISTS (SELECT 1 FROM awards a WHERE a.nog = o.nog
            AND a.status_detail IS DISTINCT FROM 'Inhabilitado')
      `);
      expect(proceso.parecidos).toMatchObject({
        n: rows[0]?.n,
        grupo: { rubro: "Salud e insumos hospitalarios" },
      });
      expect(proceso.parecidos?.n).toBeGreaterThanOrEqual(5);
      expect(proceso.parecidos?.medianaOfertas).toEqual(expect.any(Number));
    });

    it("mismo producto en otra unidad: sale con unidad, ofertas y monto", async () => {
      // Los otros 5 NOG del código 10578 pasan a otra unidad.
      await cambiando(
        `UPDATE tenders SET unit_gcuc = 'OTRA'
         WHERE title ILIKE '%10,578%' AND nog <> 32132468`,
        async (db) => {
          const proceso = await obtenerProcesoAnalisis(db, "32132468");
          expect(proceso?.mismoProducto?.total).toBe(5);
          expect(proceso?.mismoProducto?.lista).toHaveLength(5);
          expect(proceso?.mismoProducto?.lista[0]).toMatchObject({
            unidad: expect.stringContaining("CAMIP 3 ZUNIL"),
            ofertas: 1,
            montoGtq: expect.stringMatching(/^\d+\.\d{2}$/),
          });
        },
      );
    });

    it("mismo producto: tope de 10, la más reciente primero, y el total", async () => {
      // Única prueba con copias: el fixture no tiene más de 10 NOG con un
      // mismo código. 12 copias de 32132794 (mismas columnas; cambian el NOG,
      // la unidad y la hora de adjudicación).
      await cambiando(
        `CREATE TEMP TABLE c ON COMMIT DROP AS
           SELECT t.*, g FROM tenders AS t, generate_series(1, 12) AS g
           WHERE t.nog = 32132794;
         UPDATE c SET nog = 99000000 + g, unit_gcuc = 'OTRA-' || g;
         ALTER TABLE c DROP COLUMN g;
         INSERT INTO tenders SELECT * FROM c;
         INSERT INTO awards (nog, award_id, supplier_id, supplier_name,
                             amount_gtq, award_date, status_detail)
           SELECT c.nog, a.award_id, a.supplier_id, a.supplier_name,
                  a.amount_gtq,
                  a.award_date + (c.nog - 99000000) * interval '1 hour',
                  a.status_detail
           FROM c JOIN awards AS a ON a.nog = 32132794;`,
        async (db) => {
          const proceso = await obtenerProcesoAnalisis(db, "32132468");
          expect(proceso?.mismoProducto?.total).toBe(12);
          expect(proceso?.mismoProducto?.lista).toHaveLength(
            MAX_MISMO_PRODUCTO,
          );
          expect(proceso?.mismoProducto?.lista[0]?.nog).toBe("99000012");
        },
      );
    });
    it("codigo_igss de la carga y de la 0007 coincide con codigoIgss de JS", async () => {
      const { rows } = await pool.query<{
        title: string | null;
        codigo_igss: string | null;
      }>("SELECT title, codigo_igss FROM tenders");
      const conCodigo = rows.filter((fila) => fila.codigo_igss !== null);
      expect(conCodigo.length).toBeGreaterThan(5);
      for (const fila of rows) {
        expect(fila.codigo_igss).toBe(codigoIgss(fila.title));
      }
      // El relleno de la migración (para filas ya cargadas) da lo mismo.
      const migracion = readFileSync(
        new URL(
          "../../etl/migrations/0007_analisis_proceso.sql",
          import.meta.url,
        ),
        "utf8",
      );
      const expresion = /SET codigo_igss = ([\s\S]*?)\nWHERE/.exec(
        migracion,
      )?.[1];
      expect(expresion).toBeDefined();
      const relleno = await pool.query<{ iguales: boolean }>(
        `SELECT bool_and(codigo_igss IS NOT DISTINCT FROM
           CASE WHEN title ILIKE '%igss%' THEN ${expresion} END) AS iguales
         FROM tenders`,
      );
      expect(relleno.rows[0]?.iguales).toBe(true);
    });
  },
);
