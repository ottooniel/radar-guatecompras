import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { inicioDeCarga } from "./alertas-config";
import { hayCargaDeHoy, sqlDeCargaDeHoy } from "./cli-hay-carga";
import { conectar } from "./postgres";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(databaseUrl === undefined)("hayCargaDeHoy", () => {
  let client: Awaited<ReturnType<typeof conectar>>;
  const consultar = async (sql: string) =>
    (await client.query(sql)).rows.length > 0 ? "1\n" : "";

  beforeAll(async () => {
    client = await conectar(
      await crearBaseConFixture(databaseUrl!, "radar_hay_carga_test"),
    );
  }, 120_000);

  afterAll(async () => {
    await client?.end();
  });

  it("cuenta solo una carga ok desde las 08:00 UTC de hoy", async () => {
    const ahora = new Date("2026-11-28T12:00:00Z");
    const con = async (estado: string, fin: string) => {
      await client.query("UPDATE etl_runs SET status = $1, finished_at = $2", [
        estado,
        fin,
      ]);
      return hayCargaDeHoy(consultar, ahora);
    };
    await expect(con("ok", "2026-11-28T08:30:00Z")).resolves.toBe(true);
    await expect(con("ok", "2026-11-28T07:59:00Z")).resolves.toBe(false);
    await expect(con("error", "2026-11-28T08:30:00Z")).resolves.toBe(false);
    expect(sqlDeCargaDeHoy(ahora)).toContain(
      inicioDeCarga(ahora).toISOString().replace(".000", ""),
    );
  });
});
