import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import {
  existeNog,
  fichaAJson,
  mesesCargados,
  obtenerFicha,
  type Ficha,
} from "./consultas";
import { MODALIDADES_ABIERTAS, esModalidadAbierta } from "./modalidades";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar la ficha");
}

describe.skipIf(databaseUrl === undefined)("ficha con el fixture real", () => {
  let pool: Pool;

  beforeAll(async () => {
    const url = await crearBaseConFixture(databaseUrl!, "radar_core_test");
    pool = new Pool({ connectionString: url });
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
  });

  async function ficha(nog: string): Promise<Ficha> {
    const leida = await obtenerFicha(pool, nog);
    if (leida === null) {
      throw new Error(`El NOG ${nog} no está en el fixture`);
    }
    return leida;
  }

  it("la descripción de un ítem sale sin datos de pacientes (web y API)", async () => {
    // El fixture no tiene ítems con «paciente»: se le pone uno a 29921414
    // en esta base de prueba.
    const { rows } = await pool.query<{ item_id: string }>(
      "SELECT item_id FROM items WHERE nog = 29921414 LIMIT 1",
    );
    const id = rows[0]!.item_id;
    const original = await pool.query<{ description: string }>(
      "SELECT description FROM items WHERE nog = 29921414 AND item_id = $1",
      [id],
    );
    await pool.query(
      "UPDATE items SET description = $2 WHERE nog = 29921414 AND item_id = $1",
      [
        id,
        "Prótesis para el paciente juan carlos perez lopez, afiliación 280233619",
      ],
    );
    try {
      const json = JSON.stringify(fichaAJson(await ficha("29921414")));
      expect(json).toContain("[dato personal oculto]");
      expect(json).not.toMatch(/juan carlos|280233619/);
    } finally {
      await pool.query(
        "UPDATE items SET description = $2 WHERE nog = 29921414 AND item_id = $1",
        [id, original.rows[0]!.description],
      );
    }
  });

  it("existeNog: sí con un NOG del fixture, no con uno que no está", async () => {
    expect(await existeNog(pool, "29921414")).toBe(true);
    expect(await existeNog(pool, "12345678")).toBe(false);
  });

  it("meses cargados: los de etl_runs ok, en orden", async () => {
    expect(await mesesCargados(pool)).toEqual(["2026-11"]);
  });

  it("NOG 29921414: cierre deducido el 12 nov 2026 a las 9:19", async () => {
    const leida = await ficha("29921414");
    expect(leida).toMatchObject({
      cierre: { tipo: "deducido", regla: "version_tras_ultima_oferta" },
      diasAbierta: 2,
      diasEvaluacion: 5,
      nOfertas: 5,
      ofertaMinGtq: "13200.00",
      ofertaMaxGtq: "84000.00",
      tipoNumero: "NOG",
      categoriaAprox: "Salud e insumos hospitalarios",
    });
    // 9:19 en Guatemala (UTC-6).
    const json = fichaAJson(leida);
    expect(json.cierre_ofertas).toMatch(/^2026-11-12T15:19:/);
    expect(json.fecha_adjudicacion).toMatch(/^2026-11-17T/);
    expect(json).toMatchObject({
      cierre_estado: "deducido",
      dias_abierta: 2,
      dias_evaluacion: 5,
      n_ofertas: 5,
      oferta_min_gtq: "13200.00",
      oferta_max_gtq: "84000.00",
      tipo_numero: "NOG",
      categoria_aprox: "Salud e insumos hospitalarios",
    });
    expect(json).not.toHaveProperty("fecha_cierre");
    expect(json).not.toHaveProperty("fecha_cierre_publicada");
  });

  it.each([
    ["25454005", "vigente", "cotización vigente"],
    ["32557515", "vigente", "convenio vigente: vigente manda"],
    ["32451350", "no_aplica", "artículo 54, adjudicado"],
    ["32321368", "sin_dato", "43 b, desierto y sin ofertas"],
  ])("NOG %s: %s (%s)", async (nog, tipo) => {
    const leida = await ficha(nog);
    expect(leida.cierre).toEqual({ tipo });
    const json = fichaAJson(leida);
    expect(json.cierre_ofertas).toBeNull();
    expect(json.cierre_estado).toBe(tipo);
  });

  it.each([
    ["null", null],
    ["vacía", ""],
    ["solo espacios", " \t\n "],
  ])("modalidad %s: no afirma que no haya plazo", async (_caso, modalidad) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE tenders SET method_detail = $1 WHERE nog = 32451350",
        [modalidad],
      );
      // obtenerFicha solo usa query(): basta la conexión de la transacción.
      const leida = await obtenerFicha(client as unknown as Pool, "32451350");
      expect(leida?.cierre).toEqual({ tipo: "sin_dato" });
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("esModalidadAbierta coincide con ILIKE en todas las modalidades", async () => {
    const { rows } = await pool.query<{ texto: string; abierta: boolean }>(
      `SELECT DISTINCT method_detail AS texto,
              method_detail ILIKE ANY ($1::text[]) AS abierta
       FROM tenders WHERE method_detail IS NOT NULL`,
      [[...MODALIDADES_ABIERTAS]],
    );
    expect(rows.length).toBeGreaterThan(5);
    for (const { texto, abierta } of rows) {
      expect(esModalidadAbierta(texto), texto).toBe(abierta);
    }
  });
});
