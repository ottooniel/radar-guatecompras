import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture.js";
import { recalcularComprasCercanas } from "./derivar.js";
import { crearCliente } from "./postgres.js";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar compras cercanas");
}

const CAMIP = [
  "32132468",
  "32132794",
  "32132999",
  "32190425",
  "32190808",
  "32191847",
];
const MILITAR = ["29921414", "29921422"];
const ESPERANZA = ["31095348", "31098916"];

interface GrupoLeido {
  ventana: number;
  grupo: string;
  codigo: string | null;
  nogs: string[];
  montos: string[];
  suma: string;
}

describe.skipIf(databaseUrl === undefined)(
  "compras cercanas en la carga",
  () => {
    let client: Client;

    beforeAll(async () => {
      client = crearCliente(
        await crearBaseConFixture(databaseUrl!, "radar_cercanas_etl_test"),
      );
      await client.connect();
    }, 120_000);

    afterAll(async () => {
      await client?.end();
    });

    async function grupos(): Promise<GrupoLeido[]> {
      const { rows } = await client.query<GrupoLeido>(`
      SELECT
        ventana,
        grupo,
        min(codigo_igss) AS codigo,
        array_agg(nog::text ORDER BY nog) AS nogs,
        array_agg(monto::text ORDER BY nog) AS montos,
        sum(monto)::text AS suma
      FROM compras_cercanas
      GROUP BY ventana, grupo
      ORDER BY ventana, sum(monto) DESC
    `);
      return rows;
    }

    /** Cambia la base, recalcula y deshace todo al final. */
    async function conCambio(
      sql: string,
      nogs: string[],
    ): Promise<GrupoLeido[]> {
      await client.query("BEGIN");
      try {
        await client.query(sql, [nogs]);
        await recalcularComprasCercanas(client);
        return await grupos();
      } finally {
        await client.query("ROLLBACK");
      }
    }

    it("arma los 3 grupos del fixture con las dos ventanas", async () => {
      const todos = await grupos();
      for (const ventana of [0, 7]) {
        const deVentana = todos.filter((g) => g.ventana === ventana);
        expect(deVentana).toEqual([
          {
            ventana,
            grupo: "U52-154-P735442-C10578-20261118",
            codigo: "10578",
            nogs: CAMIP,
            montos: CAMIP.map(() => "88972.80"),
            suma: "533836.80",
          },
          {
            ventana,
            grupo: "U281-2-P7993013-C0-20261117",
            codigo: null,
            nogs: ESPERANZA,
            montos: ["89832.00", "89889.00"],
            suma: "179721.00",
          },
          {
            ventana,
            grupo: "U6-1-P101261128-C0-20261117",
            codigo: null,
            nogs: MILITAR,
            montos: ["84000.00", "80700.00"],
            suma: "164700.00",
          },
        ]);
      }
    });

    it("dos compras con códigos IGSS distintos no forman grupo", async () => {
      const cambiados = await conCambio(
        "UPDATE tenders SET codigo_igss = '99999' WHERE nog = ANY($1::bigint[])",
        [CAMIP[0]!],
      );
      const camip = cambiados.filter((g) => g.grupo.startsWith("U52-154"));
      expect(camip.map((g) => g.nogs)).toEqual([
        CAMIP.slice(1),
        CAMIP.slice(1),
      ]);
      expect(camip.every((g) => g.suma === "444864.00")).toBe(true);
    });

    it("una adjudicación «Inhabilitado» no cuenta", async () => {
      const cambiados = await conCambio(
        "UPDATE awards SET status_detail = 'Inhabilitado' WHERE nog = ANY($1::bigint[])",
        [ESPERANZA[0]!],
      );
      expect(cambiados.some((g) => g.grupo.startsWith("U281-2"))).toBe(false);
    });

    it("una compra de Q90,000 o más no entra", async () => {
      const cambiados = await conCambio(
        "UPDATE awards SET amount_gtq = 90000 WHERE nog = ANY($1::bigint[])",
        [ESPERANZA[0]!],
      );
      expect(cambiados.some((g) => g.grupo.startsWith("U281-2"))).toBe(false);
    });

    it("una compra de menos de Q80,000 no entra", async () => {
      const cambiados = await conCambio(
        "UPDATE awards SET amount_gtq = 79999.99 WHERE nog = ANY($1::bigint[])",
        [MILITAR[1]!],
      );
      expect(cambiados.some((g) => g.grupo.startsWith("U6-1"))).toBe(false);
    });

    it("a 7 días forman grupo de 7 días; a 8 días, ninguno", async () => {
      const mover = (dias: number) =>
        conCambio(
          `UPDATE awards SET award_date = award_date + interval '${dias} days'
         WHERE nog = ANY($1::bigint[])`,
          [MILITAR[1]!],
        );
      const siete = (await mover(7)).filter((g) => g.grupo.startsWith("U6-1"));
      expect(siete.map((g) => [g.ventana, g.nogs])).toEqual([[7, MILITAR]]);
      const ocho = (await mover(8)).filter((g) => g.grupo.startsWith("U6-1"));
      expect(ocho).toEqual([]);
    });

    it("recalcular dos veces deja la misma tabla", async () => {
      const antes = await grupos();
      await client.query("BEGIN");
      await recalcularComprasCercanas(client);
      await client.query("COMMIT");
      expect(await grupos()).toEqual(antes);
    });
  },
);
