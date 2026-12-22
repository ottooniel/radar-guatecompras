import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { enSerie } from "../../../test/en-serie";
import { fechaDeCierre, textoCierre } from "./cierre";
import { obtenerFicha } from "./consultas";
import { esCompraAbierta } from "./modalidades";
import {
  buscarAbiertas,
  contarAbiertas,
  obtenerDetalleOportunidad,
  type OpcionesAbiertas,
} from "./oportunidades";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar el cierre");
}

const gt = (fecha: string) => new Date(`${fecha}:00-06:00`);
/** ICU separa «a. m.» con espacios que cambian según la versión de Node. */
const texto = (cierre: string | null, ahora: string) =>
  textoCierre(
    cierre === null ? null : gt(cierre).toISOString(),
    gt(ahora),
  ).replace(/[\u00a0\u202f]/gu, " ");

describe("textoCierre: con el calendario de Guatemala", () => {
  it.each([
    ["2026-12-21T14:00", "2026-12-21T09:00", "Cierra hoy, 2:00 p. m."],
    ["2026-12-22T08:00", "2026-12-21T16:00", "Cierra mañana, 8:00 a. m."],
    // Dos días de calendario, aunque falten menos de 48 horas.
    [
      "2026-12-23T09:00",
      "2026-12-21T16:00",
      "Cierra el 23 dic, 9:00 a. m. · te quedan 2 días",
    ],
    // 11:30 p. m. en Guatemala ya es el día siguiente en UTC.
    ["2026-12-21T23:45", "2026-12-21T23:30", "Cierra hoy, 11:45 p. m."],
    ["2026-12-22T08:00", "2026-12-21T23:30", "Cierra mañana, 8:00 a. m."],
    ["2026-12-22T08:00", "2026-12-22T00:30", "Cierra hoy, 8:00 a. m."],
    ["2026-12-23T08:00", "2026-12-22T00:30", "Cierra mañana, 8:00 a. m."],
    // Cambio de año.
    ["2027-01-01T08:00", "2026-12-31T23:30", "Cierra mañana, 8:00 a. m."],
    ["2027-01-01T08:00", "2027-01-01T00:30", "Cierra hoy, 8:00 a. m."],
    [
      "2027-01-11T08:30",
      "2026-12-31T23:30",
      "Cierra el 11 ene 2027, 8:30 a. m. · te quedan 11 días",
    ],
    // Ya pasó: a la hora exacta, cerrada.
    ["2026-12-21T14:00", "2026-12-21T14:00", "Cerró el 21 dic, 2:00 p. m."],
    [
      "2026-12-31T08:00",
      "2027-01-01T00:30",
      "Cerró el 31 dic 2026, 8:00 a. m.",
    ],
    [null, "2026-12-21T16:00", "Fecha de cierre: consúltala en Guatecompras"],
  ])("cierre %s visto %s: %s", (cierre, ahora, esperado) => {
    expect(texto(cierre, ahora)).toBe(esperado);
  });

  it("para el correo, día y hora sin «hoy» ni días que faltan", () => {
    expect(
      fechaDeCierre(
        gt("2026-12-21T23:45").toISOString(),
        gt("2026-12-01T08:00"),
      ).replace(/[\u00a0\u202f]/gu, " "),
    ).toBe("21 dic, 11:45 p. m.");
  });
});

/** Vigente que cierra el 21 dic 2026 a las 2:00 p. m. */
const A_LAS_DOS = "32906056";
/** Adjudicada: el ETL dedujo su cierre. */
const ADJUDICADA = "32749902";
/** Tres casi iguales de la misma unidad; las tres cierran el 22 a las 8:30. */
const GRUPO = ["33112770", "33112797", "33112878"];

describe.skipIf(databaseUrl === undefined)(
  "cierre publicado con registros reales de diciembre",
  () => {
    let pool: Pool;

    beforeAll(async () => {
      pool = new Pool({
        connectionString: await crearBaseConFixture(
          databaseUrl!,
          "radar_cierre_test",
          "2026-12",
        ),
      });
    }, 120_000);

    afterAll(async () => {
      await pool?.end();
    });

    const buscar = (
      ahora: string,
      opciones: Partial<OpcionesAbiertas> = {},
      db = pool,
    ) =>
      buscarAbiertas(db, {
        pagina: 1,
        limit: 50,
        ahora: gt(ahora),
        ...opciones,
      });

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

    it("a la 1:59 p. m. está abierta y a las 2:00 ya no, sin volver a cargar", async () => {
      for (const [ahora, abierta] of [
        ["2026-12-21T13:59", true],
        ["2026-12-21T14:00", false],
      ] as const) {
        const pagina = await buscar(ahora);
        expect(pagina.compras.some((c) => c.nog === A_LAS_DOS)).toBe(abierta);
        expect(pagina.total).toBe(pagina.compras.length);
        expect(pagina.total).toBe(abierta ? 7 : 6);
        expect(await contarAbiertas(pool, gt(ahora))).toBe(pagina.total);
        const detalle = await obtenerDetalleOportunidad(pool, A_LAS_DOS, {
          ahora: gt(ahora),
        });
        expect(detalle).toMatchObject({ abierta, cerrada: !abierta });
        expect(esCompraAbierta(detalle!.ficha, gt(ahora))).toBe(abierta);
      }
    });

    it.each([
      ["sin fecha", "tender_end = NULL"],
      [
        "con una fecha anterior a la publicación",
        "tender_end = date_published - interval '1 hour'",
      ],
      ["con la misma fecha de la publicación", "tender_end = date_published"],
    ])("%s sigue visible y no muestra cierre", async (_caso, cambio) => {
      await cambiando(
        `UPDATE tenders SET ${cambio} WHERE nog = ${A_LAS_DOS}`,
        async (db) => {
          const { compras } = await buscar("2026-12-22T00:30", {}, db);
          expect(compras.find((c) => c.nog === A_LAS_DOS)).toMatchObject({
            cierrePublicado: null,
          });
          const ficha = await obtenerFicha(db, A_LAS_DOS);
          expect(ficha?.cierrePublicado).toBeNull();
        },
      );
    });

    it("una modalidad sin plazo de ofertas no tiene cierre publicado", async () => {
      await cambiando(
        `UPDATE tenders SET method_detail = 'Casos de Excepción' WHERE nog = ${A_LAS_DOS}`,
        async (db) => {
          const ficha = await obtenerFicha(db, A_LAS_DOS);
          expect(ficha?.cierrePublicado).toBeNull();
        },
      );
    });

    it("ya no vigente, con tender_end igual a la adjudicación: manda cierre_ofertas", async () => {
      await cambiando(
        `UPDATE tenders SET tender_end = fecha_adjudicacion WHERE nog = ${ADJUDICADA}`,
        async (db) => {
          const ficha = await obtenerFicha(db, ADJUDICADA);
          expect(ficha?.cierrePublicado).toBeNull();
          expect(ficha?.cierre).toMatchObject({ tipo: "deducido" });
          const fecha = ficha?.cierre.tipo === "deducido" && ficha.cierre.fecha;
          // 4 dic 2026, 9:00 a. m., con los minutos que tarda la versión.
          expect(fecha).toMatch(/^2026-12-04T15:0/);
          expect(fecha).not.toBe(ficha?.fechaAdjudicacion);
        },
      );
    });

    it("«Cierran pronto»: primero la que cierra antes, sin fecha al final", async () => {
      await cambiando(
        "UPDATE tenders SET tender_end = NULL WHERE nog = 33087520",
        async (db) => {
          const { compras } = await buscar(
            "2026-12-21T13:00",
            { orden: "cierre" },
            db,
          );
          expect(compras.map((c) => c.nog)).toEqual([
            A_LAS_DOS,
            // Empatan: la publicada más tarde va primero.
            "33112770",
            "33112797",
            "33112878",
            "32965311",
            "32739559",
            "33087520",
          ]);
        },
      );
    });

    it("sin pedir orden sigue por fecha de publicación", async () => {
      const { compras } = await buscar("2026-12-21T13:00");
      const fechas = compras.map((c) => c.fechaPublicacion!);
      expect(fechas).toEqual([...fechas].sort().reverse());
    });

    it("casi iguales: la fila trae el primer cierre y dice si no son a la vez", async () => {
      const opciones = { agrupar: true, orden: "cierre" } as const;
      const fila = async (db: Pool) =>
        (await buscar("2026-12-21T16:00", opciones, db)).compras.find(
          (c) => c.casiIguales > 0,
        );
      expect(await fila(pool)).toMatchObject({
        casiIguales: 3,
        cierrePublicado: gt("2026-12-22T08:30").toISOString(),
        cierresDistintos: false,
      });
      for (const [valor, primero] of [
        ["'2026-12-21T17:00:00-06:00'", "2026-12-21T17:00"],
        ["NULL", "2026-12-22T08:30"],
      ] as const) {
        await cambiando(
          `UPDATE tenders SET tender_end = ${valor} WHERE nog = ${GRUPO[2]}`,
          async (db) => {
            expect(await fila(db)).toMatchObject({
              casiIguales: 3,
              cierrePublicado: gt(primero).toISOString(),
              cierresDistintos: true,
            });
          },
        );
      }
    });

    it("de hace 70 días: abierta solo si publica un cierre que no ha pasado", async () => {
      const ahora = "2026-12-21T16:00";
      const NOG = "33087520";
      for (const [cierre, abierta, vigenteVieja] of [
        ["'2026-12-23T09:30:00-06:00'", true, false],
        ["NULL", false, true],
        ["'2026-12-21T16:00:00-06:00'", false, false],
      ] as const) {
        await cambiando(
          `UPDATE tenders SET tender_end = ${cierre},
             date_published = '2026-10-12T16:00:00-06:00' WHERE nog = ${NOG}`,
          async (db) => {
            const { compras, total } = await buscar(ahora, {}, db);
            expect(compras.some((c) => c.nog === NOG)).toBe(abierta);
            expect(total).toBe(compras.length);
            const detalle = await obtenerDetalleOportunidad(db, NOG, {
              ahora: gt(ahora),
            });
            expect(detalle).toMatchObject({ abierta, vigenteVieja });
            expect(esCompraAbierta(detalle!.ficha, gt(ahora))).toBe(abierta);
          },
        );
      }
    });

    it.each([0, 1, 2])("grupo con %i abiertas: trae solo esas", async (n) => {
      await cambiando(
        `UPDATE tenders SET tender_end = '2026-12-21T15:00:00-06:00'
         WHERE nog = ANY ('{${GRUPO.slice(n).join(",")}}')`,
        async (db) => {
          const pagina = await buscar(
            "2026-12-21T16:00",
            { agrupar: true, grupo: GRUPO[2] },
            db,
          );
          expect(pagina.compras.map((c) => c.nog)).toEqual(GRUPO.slice(0, n));
          expect(pagina.filas).toBe(n === 0 ? null : n);
        },
      );
    });

    it("«Ver los N» sirve aunque la compra del enlace ya cerró", async () => {
      await cambiando(
        `UPDATE tenders SET tender_end = '2026-12-21T15:00:00-06:00' WHERE nog = ${GRUPO[0]}`,
        async (db) => {
          const { compras } = await buscar(
            "2026-12-21T16:00",
            { agrupar: true, grupo: GRUPO[0] },
            db,
          );
          expect(compras.map((c) => c.nog)).toEqual([GRUPO[1], GRUPO[2]]);
        },
      );
    });
  },
);
