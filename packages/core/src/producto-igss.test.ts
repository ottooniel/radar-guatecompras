import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { codigoIgss, codigoIgssSql, solicitudIgss } from "./producto-igss";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar el código IGSS");
}

describe("código IGSS y solicitud desde el título", () => {
  it.each([
    [
      "CÓDIGO IGSS 10,403 CANAGLIFLOZINA HEMIHIDRATO, COMPRIMIDO RECUBIERTO 300MG. SOLICITUD: 4394/2026.",
      "10403",
      { palabra: "Solicitud", numero: "4394/2026" },
    ],
    [
      "Vitamina B12 Solución inyectable 5,000 mcg, vial o ampolla 2 ml - 5 ml; Código IGSS 425;",
      "425",
      null,
    ],
    [
      "FRESA DE DIAMANTE GRANO FINO, UNIDAD. CODIGO IGSS: 16158, P. 9265/2026",
      "16158",
      null,
    ],
    [
      "PEDIDO No. 20127/2026; CODIGO IGSS: 707; GEMCITABINA",
      "707",
      { palabra: "Pedido", numero: "20127/2026" },
    ],
    [
      "OTORRINOLARINGOLOGIA PROCEDIMIENTO Septoplastía; Pedido 1680/2026.",
      null,
      { palabra: "Pedido", numero: "1680/2026" },
    ],
    ["CODIGO 637 Propranolol clorhidrato Tableta 40 mg", null, null],
    [null, null, null],
  ])("%s", (titulo, codigo, solicitud) => {
    expect(codigoIgss(titulo)).toBe(codigo);
    expect(solicitudIgss(titulo)).toEqual(solicitud);
  });
});

describe.skipIf(databaseUrl === undefined)(
  "la expresión SQL coincide con codigoIgss",
  () => {
    let pool: Pool;

    beforeAll(async () => {
      const url = await crearBaseConFixture(
        databaseUrl!,
        "radar_producto_igss_test",
      );
      pool = new Pool({ connectionString: url });
    }, 120_000);

    afterAll(async () => {
      await pool?.end();
    });

    it("da lo mismo en los 200 títulos del fixture", async () => {
      const { rows } = await pool.query<{
        title: string | null;
        codigo: string | null;
      }>(`SELECT title, ${codigoIgssSql("title")} AS codigo FROM tenders`);
      expect(rows).toHaveLength(200);
      for (const fila of rows) {
        expect(fila.codigo, fila.title ?? "").toBe(codigoIgss(fila.title));
      }
      const conCodigo = rows.filter((fila) => fila.codigo !== null);
      expect(conCodigo.length).toBeGreaterThanOrEqual(35);
    });
  },
);
