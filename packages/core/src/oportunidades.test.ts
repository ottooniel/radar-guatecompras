import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { enSerie } from "../../../test/en-serie";
import { claveProductoSql } from "./clave-producto";
import { estimarPlazo } from "./estimacion";
import {
  DIAS_PUBLICACION_ABIERTA,
  esModalidadAbierta,
  MODALIDADES,
  modalidadCorta,
  patronesDe,
  publicadaReciente,
} from "./modalidades";
import {
  CLAVE_CASI_IGUALES,
  buscarAbiertas,
  contarAbiertas,
  obtenerDetalleOportunidad,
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

    it("cuenta cada modalidad con los demás filtros y conserva la respuesta habitual", async () => {
      for (const filtros of [
        {},
        { q: "guantes" },
        { departamentos: ["Guatemala"] },
        { excluir: "servicio" },
        { soloNuevas: true },
      ]) {
        const base = { ahora: AHORA, pagina: 1, limit: 2, ...filtros };
        const normal = await buscarAbiertas(pool, base);
        expect(normal).not.toHaveProperty("porModalidad");
        const { porModalidad, ...resto } = await buscarAbiertas(pool, {
          ...base,
          contarModalidades: true,
        });
        expect(resto).toStrictEqual(normal);
        const nuevas = "soloNuevas" in filtros;
        expect(porModalidad?.todas).toBe(nuevas ? normal.nuevas : normal.total);
        for (const m of MODALIDADES) {
          const lista = await buscarAbiertas(pool, {
            ...base,
            modalidades: [m.patron],
            contarModalidades: true,
          });
          expect(lista.porModalidad).toEqual(porModalidad);
          expect(porModalidad?.[m.valor]).toBe(
            nuevas ? lista.nuevas : lista.total,
          );
        }
      }
    });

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
        await prueba(enSerie<Pool>(client));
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

    it("el conteo de Inicio es el total de la bandeja sin filtros", async () => {
      const bandeja = await buscar({ limit: 20 });
      expect(bandeja.total).toBeGreaterThan(20);
      expect(await contarAbiertas(pool, AHORA)).toBe(bandeja.total);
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

    it("por modalidad: cada valor de la URL trae solo la suya y suman el total", async () => {
      let suma = 0;
      for (const { valor, corto } of MODALIDADES) {
        const { compras, total } = await buscar({
          modalidades: patronesDe([valor]),
        });
        expect(compras).toHaveLength(total);
        for (const { modalidad } of compras) {
          expect(modalidadCorta(modalidad)).toBe(corto);
        }
        suma += total;
      }
      expect(suma).toBe((await buscar()).total);
    });

    it("un grupo de casi iguales avisa si junta modalidades", async () => {
      const grupo = async (db?: Pool) =>
        (await buscar({ agrupar: true }, db)).compras.find(
          (c) => c.casiIguales > 0,
        );
      const antes = await grupo();
      expect(antes?.modalidadesDistintas).toBe(false);
      await cambiando(
        "UPDATE tenders SET method_detail = $2 WHERE nog = $1",
        [antes?.nog, CD],
        async (db) =>
          expect((await grupo(db))?.modalidadesDistintas).toBe(true),
      );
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

    it("el resumen de parecidas es el mismo que calcularlo compra por compra", async () => {
      // Todas las compras del fixture como abiertas, también las adjudicadas:
      // su propia adjudicación no cuenta.
      await cambiando(
        `UPDATE tenders SET status_detail = 'Vigente', tipo_numero = 'NOG',
           method_detail = 'Cotización (Art. 38 LCE)', tender_end = NULL,
           date_published = $1`,
        [AHORA],
        async (db) => {
          // El cálculo de antes, tal cual: una subconsulta por fila.
          const { rows } = await db.query<{ nog: string; par: unknown }>(`
            SELECT t.nog::text AS nog,
              CASE WHEN t.unit_gcuc IS NOT NULL AND t.categoria_aprox IS NOT NULL
                THEN to_jsonb(par) END AS par
            FROM tenders AS t
            CROSS JOIN LATERAL (
              SELECT
                count(*)::int AS n,
                round(percentile_cont(0.5) WITHIN GROUP (ORDER BY m.monto)::numeric, 2)::text AS mediana,
                round(percentile_cont(0.25) WITHIN GROUP (ORDER BY m.monto)::numeric, 2)::text AS p25,
                round(percentile_cont(0.75) WITHIN GROUP (ORDER BY m.monto)::numeric, 2)::text AS p75,
                min(m.monto)::text AS minimo,
                max(m.monto)::text AS maximo
              FROM (
                SELECT o.nog, sum(a.amount_gtq) AS monto
                FROM tenders AS o
                JOIN awards AS a ON a.nog = o.nog
                WHERE o.unit_gcuc = t.unit_gcuc
                  AND o.categoria_aprox = t.categoria_aprox
                  AND o.nog <> t.nog
                  AND a.status_detail IS DISTINCT FROM 'Inhabilitado'
                GROUP BY o.nog
                HAVING sum(a.amount_gtq) IS NOT NULL
              ) AS m
            ) AS par`);
          const antes = Object.fromEntries(rows.map((f) => [f.nog, f.par]));
          const { compras } = await buscar({}, db);
          expect(compras).toHaveLength(200);
          expect(
            Object.fromEntries(
              compras.map((c) => {
                if (c.parecidas === null) return [c.nog, null];
                const { base, ...cifras } = c.parecidas;
                expect(base).toBe("unidad_rubro");
                return [c.nog, cifras];
              }),
            ),
          ).toEqual(antes);
          expect(
            compras.filter((c) => (c.parecidas?.n ?? 0) > 1).length,
          ).toBeGreaterThan(10);
        },
      );
    });

    it("parecidas no cuenta la propia compra", async () => {
      await cambiando(
        // Adjudicada: su tender_end es de noviembre y ya pasó.
        "UPDATE tenders SET status_detail = 'Vigente', tender_end = NULL WHERE nog = 32132468",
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

    it("por relevancia: primero las que tienen la palabra en el título, cada parte de la más reciente a la más antigua", async () => {
      let mezcladas = 0;
      for (const q of ["mantenimiento", "equipo", "servicio", "insumos"]) {
        const relevancia = await buscar({
          q,
          agrupar: false,
          orden: "relevancia",
        });
        const recientes = await buscar({
          q,
          agrupar: false,
          orden: "recientes",
        });
        expect(relevancia.total).toBe(recientes.total);
        const marcas = relevancia.compras.map((c) => c.enTitulo);
        const primeraSin = marcas.indexOf(false);
        if (primeraSin > 0) mezcladas += 1;
        if (primeraSin >= 0) {
          expect(marcas.slice(primeraSin)).not.toContain(true);
        }
        for (const parte of [true, false]) {
          const fechas = relevancia.compras
            .filter((c) => c.enTitulo === parte)
            .map((c) => c.fechaPublicacion ?? "");
          expect(fechas).toEqual([...fechas].sort().reverse());
        }
        const fechas = recientes.compras.map((c) => c.fechaPublicacion ?? "");
        expect(fechas).toEqual([...fechas].sort().reverse());
      }
      expect(mezcladas).toBeGreaterThan(0);
    });

    it("sin palabra buscada, todas cuentan como «en el título»", async () => {
      const { compras } = await buscar({ limit: 20 });
      expect(compras.every((c) => c.enTitulo)).toBe(true);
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

    describe("corte de 60 días por fecha de publicación", () => {
      const NOG = "29870968";
      const haceDias = (dias: number) =>
        new Date(AHORA.getTime() - dias * 24 * 60 * 60 * 1000);

      it.each([
        [59, true],
        [60, true],
        [61, false],
      ])(
        "publicada hace %i días: lista, conteos y búsqueda dicen %s",
        async (dias, entra) => {
          expect(DIAS_PUBLICACION_ABIERTA).toBe(60);
          const total = (await buscar()).total;
          await cambiando(
            "UPDATE tenders SET date_published = $1 WHERE nog = $2",
            [haceDias(dias), NOG],
            async (db) => {
              const lista = await buscar({}, db);
              expect(lista.compras.some((c) => c.nog === NOG)).toBe(entra);
              expect(lista.total).toBe(entra ? total : total - 1);
              const guardada = await buscar({ nogs: [NOG] }, db);
              expect(guardada.total).toBe(entra ? 1 : 0);
              const busqueda = await buscar({ q: "camino" }, db);
              expect(busqueda.compras.some((c) => c.nog === NOG)).toBe(entra);
              const detalle = await obtenerDetalleOportunidad(db, NOG, {
                ahora: AHORA,
              });
              expect(detalle?.abierta).toBe(entra);
              expect(detalle?.vigenteVieja).toBe(!entra);
            },
          );
          expect(publicadaReciente(haceDias(dias).toISOString(), AHORA)).toBe(
            entra,
          );
        },
      );

      it.each([
        ["un NPG", "tipo_numero = 'NPG'"],
        [
          "una modalidad sin plazo de ofertas",
          "method_detail = 'Casos de Excepción'",
        ],
      ])(
        "%s vigente y viejo no lleva la nota de 60 días",
        async (_nombre, cambio) => {
          await cambiando(
            `UPDATE tenders SET ${cambio}, date_published = $1 WHERE nog = $2`,
            [haceDias(90), NOG],
            async (db) => {
              const detalle = await obtenerDetalleOportunidad(db, NOG, {
                ahora: AHORA,
              });
              expect(detalle).toMatchObject({
                abierta: false,
                vigenteVieja: false,
              });
            },
          );
        },
      );

      it("sin fecha de publicación no es compra abierta", async () => {
        await cambiando(
          "UPDATE tenders SET date_published = NULL WHERE nog = $1",
          [NOG],
          async (db) => {
            expect((await buscar({ nogs: [NOG] }, db)).total).toBe(0);
            const detalle = await obtenerDetalleOportunidad(db, NOG, {
              ahora: AHORA,
            });
            expect(detalle).toMatchObject({
              abierta: false,
              vigenteVieja: false,
            });
          },
        );
        expect(publicadaReciente(null, AHORA)).toBe(false);
      });
    });

    describe("detalle de oportunidad", () => {
      const detalle = (nog: string, db = pool) =>
        obtenerDetalleOportunidad(db, nog, { ahora: AHORA });

      it("un NOG que no existe devuelve null", async () => {
        expect(await detalle("1")).toBeNull();
      });

      it("vigente: cierre «vigente», plazo y 5 o más parecidas con mediana", async () => {
        // Como arriba: en el fixture ninguna vigente tiene plazo ni parecidas.
        // Se reabre 31947042 (real, en Evaluación) dentro de la transacción.
        await cambiando(
          "UPDATE tenders SET status_detail = 'Vigente' WHERE nog = 31947042",
          [],
          async (db) => {
            const d = await detalle("31947042", db);
            expect(d?.ficha.cierre).toEqual({ tipo: "vigente" });
            expect(d?.abierta).toBe(true);
            expect(d?.plazo).toMatchObject({ n: 18, mediana: 4 });
            expect(d?.meses).toBe(1);
            // Las 6 de la 52-154 con el mismo rubro: el mismo n que la bandeja.
            const enBandeja = await buscarAbiertas(db, {
              nogs: ["31947042"],
              pagina: 1,
              limit: 1,
              ahora: AHORA,
            });
            expect(d?.parecidas?.n).toBe(enBandeja.compras[0]?.parecidas?.n);
            expect(d?.parecidas).toMatchObject({
              n: 6,
              montos: {
                n: 6,
                minimo: "88972.80",
                maximo: "88972.80",
                mediana: "88972.80",
                p25: "88972.80",
                p75: "88972.80",
                observados: [],
              },
              ofertas: { n: 6, mediana: 1, observados: [] },
              diasEvaluacion: { n: 6, mediana: 2, observados: [] },
            });
            const lista = d?.parecidas?.lista ?? [];
            expect(lista).toHaveLength(6);
            const fechas = lista.map((c) => c.adjudicada ?? "");
            expect(fechas).toEqual([...fechas].sort().reverse());
            expect(lista[0]).toMatchObject({
              montoGtq: "88972.80",
              ofertas: 1,
              diasEvaluacion: 2,
            });
            expect(lista[0]?.titulo).toMatch(/^CÓDIGO IGSS 10,578 LIRAGLUTIDE/);
            expect(lista[0]?.proveedores.length).toBeGreaterThan(0);
            // Valores de las gráficas: uno por parecida, en el orden de la
            // lista, y el conteo de ofertas sobre todas.
            expect(d?.parecidas?.valores).toEqual({
              monto: lista.map((c) => Number(c.montoGtq)),
              ofertas: lista.map((c) => c.ofertas),
              dias: lista.map((c) => c.diasEvaluacion),
            });
            expect(d?.parecidas?.conteoOfertas).toEqual([
              { ofertas: 1, compras: 6 },
            ]);
          },
        );
      });

      it("hasta 10 parecidas en la lista y 150 valores; el resumen cuenta todas", async () => {
        // Copias de una parecida real (mismas columnas y valores; cambian el
        // NOG y la fecha) para pasar de 10: el fixture tiene a lo sumo 6.
        await cambiando(
          `WITH copias AS (
             INSERT INTO tenders (nog, ocid, title, status_detail, method_detail,
               category, date_published, unit_gcuc, unit_name, buyer_nit,
               buyer_name, department, source_month, tipo_numero,
               categoria_aprox, dias_evaluacion, n_ofertas)
             SELECT 900000000 + g, ocid || '-' || g, title, status_detail,
               method_detail, category, date_published - g * interval '1 day',
               unit_gcuc, unit_name, buyer_nit, buyer_name, department,
               source_month, tipo_numero, categoria_aprox, dias_evaluacion,
               n_ofertas
             FROM tenders, generate_series(1, 160) AS g
             WHERE nog = 32132468
             RETURNING nog
           )
           INSERT INTO awards (nog, award_id, supplier_id, supplier_name,
             amount_gtq, award_date, status_detail)
           SELECT c.nog, a.award_id, a.supplier_id, a.supplier_name,
             a.amount_gtq, a.award_date - (c.nog - 900000000) * interval '1 day',
             a.status_detail
           FROM copias AS c, awards AS a
           WHERE a.nog = 32132468`,
          [],
          async (db) => {
            const d = await detalle("31947042", db);
            expect(d?.parecidas?.n).toBe(166);
            expect(d?.parecidas?.lista).toHaveLength(10);
            expect(d?.parecidas?.montos.n).toBe(166);
            const { valores, conteoOfertas, lista } = d!.parecidas!;
            expect(valores.monto).toHaveLength(150);
            expect(valores.ofertas).toHaveLength(150);
            expect(valores.dias).toHaveLength(150);
            // Las más recientes primero: las 10 de la lista abren el arreglo.
            expect(valores.monto.slice(0, 10)).toEqual(
              lista.map((c) => Number(c.montoGtq)),
            );
            // Las 150 más recientes según la base.
            // Las 150 más recientes según la base, con sus valores.
            const { rows } = await db.query<{
              monto: number;
              ofertas: number | null;
              dias: number | null;
            }>(
              `SELECT sum(a.amount_gtq)::float8 AS monto,
                 nullif(t.n_ofertas, 0) AS ofertas, t.dias_evaluacion AS dias
               FROM awards AS a JOIN tenders AS t USING (nog)
               WHERE (t.unit_gcuc, t.categoria_aprox) =
                   (SELECT unit_gcuc, categoria_aprox FROM tenders WHERE nog = 31947042)
                 AND t.nog <> 31947042
                 AND a.status_detail IS DISTINCT FROM 'Inhabilitado'
               GROUP BY t.nog
               ORDER BY min(a.award_date) DESC, t.nog DESC
               LIMIT 150`,
            );
            expect(valores).toEqual({
              monto: rows.map((r) => r.monto),
              ofertas: rows.map((r) => r.ofertas),
              dias: rows.map((r) => r.dias),
            });
            // El conteo de ofertas cuenta las 166, no solo las 150.
            expect(conteoOfertas).toEqual([{ ofertas: 1, compras: 166 }]);
          },
        );
      });

      const VACIA = {
        n: 0,
        mediana: null,
        p25: null,
        p75: null,
        minimo: null,
        maximo: null,
        observados: [],
      };

      it("0 parecidas: resumen vacío sin errores", async () => {
        const d = await detalle("25454005");
        expect(d?.ficha.estado).toBe("Vigente");
        expect(d?.parecidas).toEqual({
          base: "unidad_rubro",
          n: 0,
          montos: VACIA,
          ofertas: VACIA,
          diasEvaluacion: VACIA,
          lista: [],
          valores: { monto: [], ofertas: [], dias: [] },
          conteoOfertas: [],
          medidas: [],
        });
      });

      it("1 a 4 parecidas: valores observados de menor a mayor", async () => {
        // 29921414 y 29921422 son las dos de la 6-1 con ese rubro: cada una
        // tiene 1 parecida. 25454005 (vigente) se pasa a esa unidad y rubro.
        const una = await detalle("29921414");
        expect(una?.abierta).toBe(false);
        expect(una?.parecidas).toMatchObject({
          n: 1,
          montos: { n: 1, observados: ["80700.00"] },
          ofertas: { n: 1, observados: [5] },
          diasEvaluacion: { n: 1, observados: [4] },
        });
        await cambiando(
          `UPDATE tenders SET unit_gcuc = '6-1',
             categoria_aprox = 'Salud e insumos hospitalarios'
           WHERE nog = 25454005`,
          [],
          async (db) => {
            const d = await detalle("25454005", db);
            expect(d?.parecidas).toMatchObject({
              n: 2,
              montos: { n: 2, observados: ["80700.00", "84000.00"] },
              ofertas: { n: 2, observados: [5, 5] },
              diasEvaluacion: { n: 2, observados: [4, 5] },
            });
            expect(d?.parecidas?.lista.map((c) => c.montoGtq)).toEqual([
              "84000.00",
              "80700.00",
            ]);
            expect(d?.parecidas?.lista[0]?.proveedores).toEqual([
              "PREMIUM GLOBAL SALES, SOCIEDAD ANONIMA",
            ]);
          },
        );
      });

      it("0 ofertas en una parecida cuenta como sin dato", async () => {
        // En el fixture ninguna parecida adjudicada trae 0 ofertas: se pone 0
        // a 29921422 (real, la parecida de 29921414) en la transacción.
        await cambiando(
          "UPDATE tenders SET n_ofertas = 0 WHERE nog = 29921422",
          [],
          async (db) => {
            const d = await detalle("29921414", db);
            expect(d?.parecidas?.n).toBe(1);
            expect(d?.parecidas?.ofertas).toEqual(VACIA);
            expect(d?.parecidas?.lista[0]?.ofertas).toBeNull();
            expect(d?.parecidas?.montos.n).toBe(1);
          },
        );
      });

      it("sin unidad o rubro: parecidas null", async () => {
        await cambiando(
          "UPDATE tenders SET categoria_aprox = NULL WHERE nog = 25454005",
          [],
          async (db) => {
            expect((await detalle("25454005", db))?.parecidas).toBeNull();
          },
        );
      });

      it("un NPG vigente no es oportunidad", async () => {
        expect((await detalle("25454005"))?.abierta).toBe(true);
        await cambiando(
          "UPDATE tenders SET tipo_numero = 'NPG' WHERE nog = 25454005",
          [],
          async (db) => {
            const d = await detalle("25454005", db);
            expect(d?.ficha.estado).toBe("Vigente");
            expect(d?.abierta).toBe(false);
          },
        );
      });
    });

    describe("comparación por producto", () => {
      // Las 6 compras adjudicadas de Liraglutide de la 52-154 (reales): cada
      // una tiene 5 del mismo producto. 31947042 (Canagliflozina, misma unidad
      // y rubro) no tiene ninguna.
      const LIRAGLUTIDE = [
        "32132468",
        "32132794",
        "32132999",
        "32190425",
        "32190808",
        "32191847",
      ];
      const [ABIERTA] = LIRAGLUTIDE as [string];
      const CANAGLIFLOZINA = "31947042";
      const REABRIR = `UPDATE tenders SET status_detail = 'Vigente', tender_end = NULL
        WHERE nog IN (${ABIERTA}, ${CANAGLIFLOZINA})`;

      /** Base y n, iguales en la bandeja y en el detalle. */
      async function comparar(nog: string, db: Pool) {
        const { compras } = await buscar(
          { nogs: [nog], porProducto: true },
          db,
        );
        const d = await obtenerDetalleOportunidad(db, nog, {
          ahora: AHORA,
          porProducto: true,
        });
        const [fila, detalle] = [compras[0]?.parecidas, d?.parecidas];
        expect(fila).toEqual({
          base: detalle?.base,
          n: detalle?.n,
          mediana: detalle?.montos.mediana,
          p25: detalle?.montos.p25,
          p75: detalle?.montos.p75,
          minimo: detalle?.montos.minimo,
          maximo: detalle?.montos.maximo,
        });
        expect(detalle?.lista).toHaveLength(Math.min(detalle?.n ?? 0, 10));
        return {
          base: detalle?.base,
          n: detalle?.n,
          lista: detalle?.lista,
          medidas: detalle?.medidas,
        };
      }

      const mismaClave = async (a: string, b: string) => {
        const { rows } = await pool.query<{ igual: boolean }>(
          `SELECT ${claveProductoSql("$1::text")} = ${claveProductoSql("$2::text")} AS igual`,
          [a, b],
        );
        return rows[0]?.igual;
      };

      // Descripciones publicadas en Guatecompras, julio a noviembre de 2026.
      it.each([
        ["Silla ejecutiva", "SILLA EJECUTIVA", true],
        [
          "CODIGO IGSS  433 - ATORVASTATINA. TABLETA 20 MG",
          "CÓDIGO IGSS: 433 - ATORVASTATINA. TABLETA 20 MG.",
          true,
        ],
        [
          "Dexmedetomidina Clorhidrato 100 Mcg/Ml vial o Ampolla 2ml Solucion inyectable.",
          "Dexmedetomidina Clorhidrato 100 Mcg/Ml vial o Ampolla 2ml Solución inyectable",
          true,
        ],
        // Mismo UNSPSC (51111716), otro producto.
        ["Bevacizumab", "Rituximab", false],
      ])("«%s» y «%s»: %s", async (a, b, igual) => {
        expect(await mismaClave(a, b)).toBe(igual);
      });

      it("con 5 usa el producto, con entidad y cantidad de cada una", async () => {
        await cambiando(REABRIR, [], async (db) => {
          const { base, n, lista } = await comparar(ABIERTA, db);
          expect({ base, n }).toEqual({ base: "producto", n: 5 });
          expect(lista?.map((c) => c.nog).sort()).toEqual(LIRAGLUTIDE.slice(1));
          expect(lista?.[0]).toMatchObject({
            entidad: "INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL -IGSS-",
            cantidad: "120.0000",
            unidadMedida: "Dispositivo prellenado - 3 Mililitro(ml)",
          });
        });
      });

      it("cuenta las unidades de medida de todas, también fuera de la lista", async () => {
        const copiada = LIRAGLUTIDE[1];
        await cambiando(
          `WITH abierta AS (${REABRIR}),
           copias AS (
             INSERT INTO tenders (nog, ocid, title, status_detail, method_detail,
               date_published, source_month, tipo_numero)
             SELECT 900000000 + g, ocid || '-' || g, title, status_detail,
               method_detail, date_published, source_month, tipo_numero
             FROM tenders, generate_series(1, 12) AS g
             WHERE nog = ${copiada}
             RETURNING nog
           ),
           productos AS (
             INSERT INTO items (nog, description, quantity, unit_name)
             SELECT c.nog, i.description, i.quantity,
               CASE WHEN c.nog = 900000012 THEN 'Caja - 1 Unidad' ELSE i.unit_name END
             FROM copias AS c, items AS i WHERE i.nog = ${copiada}
           )
           INSERT INTO awards (nog, award_id, amount_gtq, award_date, status_detail)
           SELECT c.nog, a.award_id, a.amount_gtq,
             a.award_date - (c.nog - 900000000) * interval '1 year', a.status_detail
           FROM copias AS c, awards AS a WHERE a.nog = ${copiada}`,
          [],
          async (db) => {
            const d = await comparar(ABIERTA, db);
            expect(d.n).toBe(17);
            expect(d.lista?.map((c) => c.unidadMedida)).not.toContain(
              "Caja - 1 Unidad",
            );
            expect(d.medidas).toEqual([
              {
                medida: "Dispositivo prellenado - 3 Mililitro(ml)",
                compras: 16,
              },
              { medida: "Caja - 1 Unidad", compras: 1 },
            ]);
          },
        );
      });

      it("sin la opción sigue por unidad y rubro", async () => {
        await cambiando(REABRIR, [], async (db) => {
          const { compras } = await buscar({ nogs: [ABIERTA] }, db);
          expect(compras[0]?.parecidas?.base).toBe("unidad_rubro");
          const d = await obtenerDetalleOportunidad(db, ABIERTA, {
            ahora: AHORA,
          });
          expect(d?.parecidas?.base).toBe("unidad_rubro");
          expect(d?.parecidas?.lista[0]).not.toHaveProperty("cantidad");
        });
      });

      it.each([
        [
          "una adjudicación inhabilitada",
          "UPDATE awards SET status_detail = 'Inhabilitado' WHERE nog = 32191847",
        ],
        [
          "una con varios productos",
          "INSERT INTO items (nog, description) VALUES (32191847, 'Jeringa')",
        ],
        [
          "una de otra modalidad",
          "UPDATE tenders SET method_detail = 'Cotización (Art. 38 LCE)' WHERE nog = 32191847",
        ],
        [
          "una de otro producto con el mismo UNSPSC",
          "UPDATE items SET description = 'Rituximab' WHERE nog = 32191847",
        ],
        [
          "la propia con varios productos",
          `INSERT INTO items (nog, description) VALUES (${ABIERTA}, 'Jeringa')`,
        ],
      ])("%s no cuenta: quedan 4 y usa el respaldo", async (_, sql) => {
        await cambiando(REABRIR, [], async (db) => {
          await db.query(sql);
          expect((await comparar(ABIERTA, db)).base).toBe("unidad_rubro");
        });
      });

      it("una descripción de menos de 4 letras no compara", async () => {
        await cambiando(REABRIR, [], async (db) => {
          await db.query(
            "UPDATE items SET description = ' .N/A. ' WHERE nog = ANY ($1::bigint[])",
            [LIRAGLUTIDE],
          );
          expect((await comparar(ABIERTA, db)).base).toBe("unidad_rubro");
        });
      });

      it("sin unidad ni rubro también compara por producto", async () => {
        await cambiando(REABRIR, [], async (db) => {
          await db.query(
            `UPDATE tenders SET unit_gcuc = NULL WHERE nog = ${ABIERTA}`,
          );
          expect(await comparar(ABIERTA, db)).toMatchObject({
            base: "producto",
            n: 5,
          });
        });
      });

      it("un medicamento nunca se compara con otro como «mismo producto»", async () => {
        // Las 200 del fixture, todas abiertas.
        await cambiando(
          "UPDATE tenders SET status_detail = 'Vigente', tender_end = NULL, tipo_numero = 'NOG', date_published = $1",
          [AHORA],
          async (db) => {
            const { compras } = await buscar(
              { porProducto: true, modalidades: ["%"] },
              db,
            );
            expect(compras).toHaveLength(200);
            const porProducto = compras.filter(
              (c) => c.parecidas?.base === "producto",
            );
            expect(porProducto.map((c) => c.nog).sort()).toEqual(LIRAGLUTIDE);
            // Canagliflozina tenía «6 parecidas»: todas de Liraglutide.
            expect(await comparar(CANAGLIFLOZINA, db)).toMatchObject({
              base: "unidad_rubro",
              n: 6,
            });
          },
        );
      });
    });

    describe("pocas ofertas", () => {
      const ABIERTA = "32132468";
      type Terminada = [estado: string, ofertas: number | null];
      const veces = (n: number, t: Terminada) =>
        Array.from({ length: n }, () => t);
      const UNA: Terminada = ["Adjudicado", 1];
      const TRES: Terminada = ["Adjudicado", 3];

      /**
       * ABIERTA (Liraglutide, real) se reabre y las `terminadas` son compras
       * reales del fixture con su descripción, y el estado y las ofertas del
       * caso. Las otras Liraglutide pasan a otro producto. `ajuste` recibe en
       * $1 el NOG de la primera.
       */
      async function conteo(
        terminadas: Terminada[],
        prueba: (db: Pool) => Promise<void>,
        ajuste?: string,
      ) {
        await cambiando(
          `UPDATE tenders SET status_detail = 'Vigente', tender_end = NULL, n_ofertas = 0
           WHERE nog = ${ABIERTA}`,
          [],
          async (db) => {
            await db.query(
              `UPDATE items SET description = 'Otro producto'
               WHERE nog <> ${ABIERTA} AND ${claveProductoSql("description")} = (
                 SELECT ${claveProductoSql("description")} FROM items WHERE nog = ${ABIERTA}
               )`,
            );
            const { rows } = await db.query<{ nog: string }>(
              `SELECT t.nog::text AS nog FROM tenders AS t
               WHERE t.nog <> ${ABIERTA} AND t.method_detail = $1
                 AND (SELECT count(*) FROM items AS i WHERE i.nog = t.nog) = 1
               ORDER BY t.nog LIMIT $2`,
              [CD, terminadas.length],
            );
            expect(rows).toHaveLength(terminadas.length);
            const nogs = rows.map((r) => r.nog);
            await db.query(
              `UPDATE tenders AS t SET status_detail = v.estado, n_ofertas = v.ofertas
               FROM unnest($1::bigint[], $2::text[], $3::int[]) AS v(nog, estado, ofertas)
               WHERE t.nog = v.nog`,
              [nogs, terminadas.map((t) => t[0]), terminadas.map((t) => t[1])],
            );
            await db.query(
              `UPDATE items SET description = (
                 SELECT upper(description) || '.' FROM items WHERE nog = ${ABIERTA}
               ) WHERE nog = ANY ($1::bigint[])`,
              [nogs],
            );
            if (ajuste !== undefined) {
              await db.query(ajuste, [nogs[0]]);
            }
            await prueba(db);
          },
        );
      }

      /** Lo mismo en la bandeja y en el detalle. */
      async function pocas(db: Pool, porProducto = true) {
        const { compras } = await buscar({ nogs: [ABIERTA], porProducto }, db);
        const detalle = await obtenerDetalleOportunidad(db, ABIERTA, {
          ahora: AHORA,
          porProducto,
        });
        expect(compras).toHaveLength(1);
        expect(detalle?.pocasOfertas).toEqual(compras[0]?.pocasOfertas);
        return compras[0]?.pocasOfertas;
      }

      const si = (terminadas: number, conUnaONinguna: number) => ({
        terminadas,
        conUnaONinguna,
      });
      const OCHO_DE_DIEZ = [...veces(8, UNA), ...veces(2, TRES)];

      it.each<[string, Terminada[], ReturnType<typeof si> | null]>([
        ["9 terminadas no alcanzan", veces(9, UNA), null],
        ["10 con 8", OCHO_DE_DIEZ, si(10, 8)],
        ["10 con 7", [...veces(7, UNA), ...veces(3, TRES)], null],
        [
          "los desiertos cuentan",
          [...veces(8, ["Desierto", 0]), ...veces(2, TRES)],
          si(10, 8),
        ],
        [
          "un adjudicado con 0 ofertas o sin el dato no cuenta en ninguno",
          [...OCHO_DE_DIEZ, ["Adjudicado", 0], ["Adjudicado", null]],
          si(10, 8),
        ],
        ["ni completa las 10", [...veces(9, UNA), ["Adjudicado", 0]], null],
        [
          "un no adjudicado cuenta solo si publica las ofertas",
          [...veces(9, UNA), ["No adjudicado", 2], ["No adjudicado", null]],
          si(10, 9),
        ],
        [
          "en Evaluación, Prescindido o Vigente no terminó",
          [
            ...veces(9, UNA),
            ["Evaluación", 1],
            ["Prescindido", 1],
            ["Vigente", 0],
          ],
          null,
        ],
      ])("%s", async (_, terminadas, esperado) => {
        await conteo(terminadas, async (db) => {
          expect(await pocas(db)).toEqual(esperado);
        });
      });

      it.each([
        [
          "de otra modalidad",
          "UPDATE tenders SET method_detail = 'Cotización (Art. 38 LCE)' WHERE nog = $1",
        ],
        [
          "con varios productos",
          "INSERT INTO items (nog, description) VALUES ($1, 'Jeringa')",
        ],
      ])("una %s no cuenta: quedan 9", async (_, ajuste) => {
        await conteo(
          veces(10, UNA),
          async (db) => expect(await pocas(db)).toBeNull(),
          ajuste,
        );
      });

      it("solo si se pide por producto y la compra sigue abierta", async () => {
        await conteo(OCHO_DE_DIEZ, async (db) => {
          expect(await pocas(db, false)).toBeNull();
          await db.query(
            `UPDATE tenders SET status_detail = 'Adjudicado', n_ofertas = 1 WHERE nog = ${ABIERTA}`,
          );
          const detalle = await obtenerDetalleOportunidad(db, ABIERTA, {
            ahora: AHORA,
            porProducto: true,
          });
          expect(detalle).toMatchObject({ abierta: false, pocasOfertas: null });
        });
      });
    });

    describe("compras casi iguales (v4.2)", () => {
      // Caso real del fixture: la Unidad Ejecutora de Conservación Vial
      // publicó el 16 nov 20 cotizaciones «S-0NN-2026 SUPERVISIÓN DE
      // PROYECTOS DE OBRA CIVIL» que solo cambian de número. En producción el
      // caso de aceptación es hemodiálisis del IGSS (14 de 20 filas).
      const DEL_GRUPO = (c: { titulo: string | null }) =>
        /SUPERVISIÓN DE PROYECTOS DE OBRA CIVIL$/u.test(c.titulo ?? "");

      it("la clave quita números de folio pero no medidas", async () => {
        const { rows } = await pool.query<{ titulo: string; clave: string }>(
          `SELECT a.title AS titulo, ${CLAVE_CASI_IGUALES} AS clave
           FROM (VALUES
             (1, 'Jeringa 3 ml descartable'),
             (2, 'Jeringa 10 ml descartable'),
             (3, 'Jeringa 10ml descartable'),
             (4, '61823/2026 Nefrología hemodiálisis'),
             (5, '61822/2026 Nefrología hemodiálisis')
           ) AS a(nog, title)
           CROSS JOIN (VALUES ('13-2', timestamptz '2026-11-16 10:00-06'))
             AS u(unit_gcuc, date_published)`.replace(
            /a\.(unit_gcuc|date_published)/g,
            "u.$1",
          ),
        );
        const clave = Object.fromEntries(rows.map((r) => [r.titulo, r.clave]));
        expect(clave["Jeringa 3 ml descartable"]).not.toBe(
          clave["Jeringa 10 ml descartable"],
        );
        expect(clave["Jeringa 10ml descartable"]).toBe(
          "13-2|2026-11-16|jeringa 10ml descartable",
        );
        expect(clave["61823/2026 Nefrología hemodiálisis"]).toBe(
          clave["61822/2026 Nefrología hemodiálisis"],
        );
      });

      it("sin agrupar, cada una es su fila", async () => {
        const todas = await buscar();
        expect(todas.compras.filter(DEL_GRUPO)).toHaveLength(20);
        expect(todas.compras.every((c) => c.casiIguales === 0)).toBe(true);
        expect(todas.filas).toBe(todas.total);
      });

      it("agrupadas: una fila con las 20, la más reciente, y las filas bajan", async () => {
        const todas = await buscar();
        const agrupadas = await buscar({ agrupar: true });
        const grupo = agrupadas.compras.filter(DEL_GRUPO);
        expect(grupo).toHaveLength(1);
        expect(grupo[0]?.casiIguales).toBe(20);
        // La que representa al grupo es la publicada de última.
        const ultima = todas.compras
          .filter(DEL_GRUPO)
          .reduce((a, b) =>
            (a.fechaPublicacion ?? "") >= (b.fechaPublicacion ?? "") ? a : b,
          );
        expect(grupo[0]?.nog).toBe(ultima.nog);
        // El total de compras no cambia; las filas a paginar sí.
        expect(agrupadas.total).toBe(todas.total);
        expect(agrupadas.filas).toBe(todas.total - 19);
        expect(agrupadas.compras).toHaveLength(todas.total - 19);
        // Las demás van solas.
        expect(
          agrupadas.compras
            .filter((c) => !DEL_GRUPO(c))
            .map((c) => c.casiIguales),
        ).toEqual(Array(todas.total - 20).fill(0));
      });

      it("«Ver las 20»: grupo = un NOG del grupo trae las 20 y nada más", async () => {
        const agrupadas = await buscar({ agrupar: true });
        const nog = agrupadas.compras.find(DEL_GRUPO)?.nog ?? "";
        const grupo = await buscar({ agrupar: true, grupo: nog });
        expect(grupo.compras).toHaveLength(20);
        expect(grupo.compras.every(DEL_GRUPO)).toBe(true);
        expect(grupo.compras.every((c) => c.casiIguales === 0)).toBe(true);
        expect(grupo.filas).toBe(20);
      });

      it("menos de 3 iguales no se juntan; otro día u otra unidad, tampoco", async () => {
        await cambiando(
          `UPDATE tenders SET date_published = date_published - interval '1 day'
           WHERE title ~ 'SUPERVISIÓN DE PROYECTOS DE OBRA CIVIL$'
             AND title !~ '^S-00[789]-'`,
          [],
          async (db) => {
            // Quedan 3 el 16 nov (S-007, S-008, S-009) y 17 el 15 nov.
            const r = await buscar({ agrupar: true }, db);
            expect(
              r.compras
                .filter(DEL_GRUPO)
                .map((c) => c.casiIguales)
                .sort(),
            ).toEqual([17, 3]);
          },
        );
        await cambiando(
          `UPDATE tenders SET date_published = date_published - interval '1 day'
           WHERE title ~ 'SUPERVISIÓN DE PROYECTOS DE OBRA CIVIL$'
             AND title !~ '^S-00[78]-'`,
          [],
          async (db) => {
            const r = await buscar({ agrupar: true }, db);
            const grupo = r.compras.filter(DEL_GRUPO);
            // 2 el 16 nov van solas; 18 el 15 nov, juntas.
            expect(grupo.map((c) => c.casiIguales).sort()).toEqual([0, 0, 18]);
          },
        );
      });

      it("pagina por filas: la segunda página sigue donde acaba la primera", async () => {
        const agrupadas = await buscar({ agrupar: true });
        const p1 = await buscar({ agrupar: true, limit: 10 });
        const p2 = await buscar({ agrupar: true, limit: 10, pagina: 2 });
        expect([...p1.compras, ...p2.compras].map((c) => c.nog)).toEqual(
          agrupadas.compras.slice(0, 20).map((c) => c.nog),
        );
      });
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
