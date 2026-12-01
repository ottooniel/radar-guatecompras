import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { estimarPlazo } from "./estimacion";
import { esModalidadAbierta } from "./modalidades";
import {
  buscarAbiertas,
  separarPalabras,
  type OpcionesAbiertas,
} from "./oportunidades";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar la bandeja");
}

/** Mediodía del 24 nov 2026 en Guatemala, un día después del último record. */
const AHORA = new Date("2026-11-24T12:00:00-06:00");
const CD = "Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)";

describe.skipIf(databaseUrl === undefined)(
  "compras abiertas con el fixture real",
  () => {
    let pool: Pool;

    beforeAll(async () => {
      const url = await crearBaseConFixture(
        databaseUrl!,
        "radar_oportunidades_test",
      );
      pool = new Pool({ connectionString: url });
    }, 120_000);

    afterAll(async () => {
      await pool?.end();
    });

    function buscar(opciones: Partial<OpcionesAbiertas> = {}, db = pool) {
      return buscarAbiertas(db, {
        pagina: 1,
        limit: 200,
        ahora: AHORA,
        ...opciones,
      });
    }

    /** Cambios dentro de una transacción que se deshace. */
    async function cambiando(
      sql: string,
      valores: unknown[],
      prueba: (db: Pool) => Promise<void>,
    ): Promise<void> {
      const client: PoolClient = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(sql, valores);
        // buscarAbiertas solo usa query(): basta la conexión.
        await prueba(client as unknown as Pool);
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
    }

    it("solo devuelve NOG vigentes de modalidad abierta", async () => {
      const { compras, total } = await buscar();
      const { rows } = await pool.query<{
        nog: string;
        method_detail: string;
      }>(
        "SELECT nog::text, method_detail FROM tenders WHERE status_detail = 'Vigente' AND tipo_numero = 'NOG'",
      );
      const esperadas = rows
        .filter((fila) => esModalidadAbierta(fila.method_detail))
        .map((fila) => fila.nog);
      expect(esperadas.length).toBeGreaterThan(20);
      expect(esperadas.length).toBeLessThan(rows.length);
      expect(compras.map((c) => c.nog).sort()).toEqual(esperadas.sort());
      expect(total).toBe(esperadas.length);
    });

    it("un NPG o un proceso en Evaluación no es una compra abierta", async () => {
      const nog = "32146396";
      for (const cambio of [
        "tipo_numero = 'NPG'",
        "status_detail = 'Evaluación'",
      ]) {
        await cambiando(
          `UPDATE tenders SET ${cambio} WHERE nog = $1`,
          [nog],
          async (db) => {
            const { compras } = await buscar({}, db);
            expect(compras.map((c) => c.nog)).not.toContain(nog);
          },
        );
      }
    });

    it("ordena de la más reciente a la más antigua y pagina sin repetir", async () => {
      const { compras } = await buscar();
      const fechas = compras.map((c) => c.fechaPublicacion ?? "");
      expect(fechas).toEqual([...fechas].sort().reverse());
      const paginas = await Promise.all(
        [1, 2].map((pagina) => buscar({ pagina, limit: 10 })),
      );
      expect(paginas.flatMap((p) => p.compras.map((c) => c.nog))).toEqual(
        compras.slice(0, 20).map((c) => c.nog),
      );
    });

    it("nueva cambia según ahora: desde las 7:00 a. m. del día anterior", async () => {
      // 29870968 se publicó el 23 nov a las 10:19 en Guatemala.
      const nueva = async (ahora: string) =>
        (await buscar({ ahora: new Date(ahora) })).compras.find(
          (c) => c.nog === "29870968",
        )?.nueva;
      expect(await nueva("2026-11-24T06:00:00-06:00")).toBe(true);
      expect(await nueva("2026-11-24T23:59:00-06:00")).toBe(true);
      expect(await nueva("2026-11-25T00:00:00-06:00")).toBe(false);

      const { compras, nuevas } = await buscar({ soloNuevas: true });
      expect(nuevas).toBe(4);
      expect(compras).toHaveLength(nuevas);
      const despues = await buscar({
        ahora: new Date("2026-11-25T12:00:00-06:00"),
      });
      expect(despues.nuevas).toBe(0);
      expect(despues.nuevasDiaAnterior).toBe(4);
      expect(despues.total).toBe((await buscar()).total);
    });

    it("el límite de las 7:00 a. m. es exacto", async () => {
      for (const [hora, esperada] of [
        ["06:59:59", false],
        ["07:00:00", true],
      ] as const) {
        await cambiando(
          "UPDATE tenders SET date_published = $1 WHERE nog = 29870968",
          [`2026-11-23T${hora}-06:00`],
          async (db) => {
            const { compras } = await buscar({ nogs: ["29870968"] }, db);
            expect(compras[0]?.nueva).toBe(esperada);
          },
        );
      }
    });

    it("plazo de la 52-154 y parecidas: 0 y una o más", async () => {
      const { compras } = await buscar();
      expect(compras.some((c) => c.parecidas?.n === 0)).toBe(true);

      // En el fixture ninguna compra de la 52-154 sigue vigente: se reabre una
      // real (en Evaluación, sin adjudicar) dentro de la transacción.
      await cambiando(
        "UPDATE tenders SET status_detail = 'Vigente' WHERE nog = 31947042",
        [],
        async (db) => {
          const { compras } = await buscar({ nogs: ["31947042"] }, db);
          expect(compras).toHaveLength(1);
          expect(compras[0]).toMatchObject({
            modalidad: CD,
            plazo: { n: 18, mediana: 4, p25: 4, p75: 5 },
            parecidas: {
              n: 6,
              mediana: "88972.80",
              minimo: "88972.80",
              maximo: "88972.80",
            },
          });
          expect(estimarPlazo(compras[0]?.plazo)).toEqual({
            tipo: "mediana",
            n: 18,
            mediana: 4,
            desde: 4,
            hasta: 5,
          });
        },
      );
    });

    it("parecidas no cuenta la propia compra", async () => {
      await cambiando(
        "UPDATE tenders SET status_detail = 'Vigente' WHERE nog = 32132468",
        [],
        async (db) => {
          const { compras } = await buscar({ nogs: ["32132468"] }, db);
          expect(compras[0]?.parecidas?.n).toBe(5);
        },
      );
    });

    // Las 4 adjudicaciones Inhabilitado del fixture: la única de su compra.
    it.each([
      [32474237, 0],
      [32504756, 1],
      [32508158, 1],
      [32571070, 0],
    ])(
      "parecidas no cuenta %i, con su adjudicación cancelada",
      async (cancelada, n) => {
        const { rows } = await pool.query<{ status_detail: string }>(
          "SELECT status_detail FROM awards WHERE nog = $1",
          [cancelada],
        );
        expect(rows).toEqual([{ status_detail: "Inhabilitado" }]);
        await cambiando(
          `UPDATE tenders AS t
           SET unit_gcuc = o.unit_gcuc, categoria_aprox = o.categoria_aprox
           FROM tenders AS o
           WHERE t.nog = 32146396 AND o.nog = $1`,
          [cancelada],
          async (db) => {
            const { compras } = await buscar({ nogs: ["32146396"] }, db);
            expect(compras[0]?.parecidas?.n).toBe(n);
          },
        );
      },
    );

    it("una compra con adjudicaciones mixtas suma solo las vigentes", async () => {
      // 32555628 tiene 3 adjudicaciones; se cancela una.
      const { rows } = await pool.query<{ id: string; resto: string }>(
        `SELECT max(id)::text AS id,
           (sum(amount_gtq) - (array_agg(amount_gtq ORDER BY id DESC))[1])::text AS resto
         FROM awards WHERE nog = 32555628`,
      );
      await cambiando(
        `WITH cancelada AS (
           UPDATE awards SET status_detail = 'Inhabilitado' WHERE id = $1
         )
         UPDATE tenders AS t
         SET unit_gcuc = o.unit_gcuc, categoria_aprox = o.categoria_aprox
         FROM tenders AS o
         WHERE t.nog = 32146396 AND o.nog = 32555628`,
        [rows[0]?.id],
        async (db) => {
          const { compras } = await buscar({ nogs: ["32146396"] }, db);
          expect(compras[0]?.parecidas).toMatchObject({
            n: 1,
            minimo: rows[0]?.resto,
            maximo: rows[0]?.resto,
          });
        },
      );
    });

    it("meses: los de etl_runs con carga correcta, sin repetir", async () => {
      expect((await buscar()).meses).toBe(1);
      await cambiando(
        `INSERT INTO etl_runs (month, rows, status) VALUES
           ('2026-10', 1, 'ok'), ('2026-11', 1, 'ok'), ('2026-09', 0, 'error')`,
        [],
        async (db) => expect((await buscar({}, db)).meses).toBe(2),
      );
    });

    it("sin unidad o sin rubro no hay con qué comparar", async () => {
      await cambiando(
        "UPDATE tenders SET unit_gcuc = NULL WHERE nog = 32146396",
        [],
        async (db) => {
          const { compras } = await buscar({ nogs: ["32146396"] }, db);
          expect(compras[0]).toMatchObject({ plazo: null, parecidas: null });
        },
      );
    });

    it("q: basta una palabra y dice cuáles coinciden, sin importar tildes", async () => {
      const { compras, total } = await buscar({
        q: "supervision, vehículos CAMINO",
      });
      expect(total).toBeGreaterThan(0);
      for (const compra of compras) {
        expect(compra.coincide.length).toBeGreaterThan(0);
      }
      expect(new Set(compras.flatMap((c) => c.coincide))).toContain(
        "supervision",
      );
      expect(new Set(compras.flatMap((c) => c.coincide))).toContain("CAMINO");
      const obras = compras.find((c) => c.nog === "29870968");
      expect(obras?.coincide).not.toContain("supervision");
    });

    it("excluir quita filas", async () => {
      const todas = await buscar();
      const supervision = await buscar({ q: "supervisión" });
      const sin = await buscar({ excluir: "supervision" });
      expect(supervision.total).toBeGreaterThan(0);
      expect(sin.total).toBe(todas.total - supervision.total);
      const quitadas = new Set(supervision.compras.map((c) => c.nog));
      expect(sin.compras.some((c) => quitadas.has(c.nog))).toBe(false);
    });

    it.each([null, "", "   "])(
      "q y excluir vacíos (%j) no rompen",
      async (q) => {
        const { total, consultaVacia } = await buscar({ q, excluir: q });
        expect(total).toBe((await buscar()).total);
        expect(consultaVacia).toBe(false);
      },
    );

    it("palabras comunes y signos no rompen", async () => {
      expect(await buscar({ q: "de la" })).toMatchObject({
        total: 0,
        consultaVacia: true,
      });
      expect(await buscar({ q: "'; & | ! :*" })).toMatchObject({ total: 0 });
      expect((await buscar({ excluir: "de la" })).total).toBe(
        (await buscar()).total,
      );
    });

    it("departamentos: uno o varios, sin importar tildes ni mayúsculas", async () => {
      const uno = await buscar({ departamentos: ["Suchitepéquez"] });
      expect(uno.total).toBe(1);
      expect(uno.compras[0]?.departamento).toBe("SUCHITEPEQUEZ");
      const dos = await buscar({
        departamentos: ["Suchitepéquez", "Retalhuleu"],
      });
      expect(dos.total).toBe(2);
    });
  },
);

it("separa las palabras por espacios y comas, sin repetir", () => {
  expect(separarPalabras(" cloro, Detergente  cloro,CLORO ")).toEqual([
    "cloro",
    "Detergente",
  ]);
  expect(separarPalabras(undefined)).toEqual([]);
});
