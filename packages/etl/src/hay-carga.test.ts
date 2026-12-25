import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { principal } from "./cli-hay-carga";
import { conectar } from "./postgres";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(databaseUrl === undefined)("cli-hay-carga", () => {
  let url: string;
  let dir: string;
  let client: Awaited<ReturnType<typeof conectar>>;
  const AHORA = new Date("2026-11-28T14:00:00Z");

  beforeAll(async () => {
    url = await crearBaseConFixture(databaseUrl!, "radar_hay_carga_test");
    client = await conectar(url);
    dir = await mkdtemp(join(tmpdir(), "radar-hay-"));
  }, 120_000);

  afterAll(async () => {
    await client?.end();
    await rm(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  /** Lo que queda en GITHUB_OUTPUT y en la consola. */
  async function correr(cadena: string, ahora = AHORA) {
    const salida = join(dir, "output");
    await rm(salida, { force: true });
    const consola = vi.spyOn(console, "log").mockImplementation(() => {});
    consola.mockClear();
    await principal({ DATABASE_URL: cadena, GITHUB_OUTPUT: salida }, ahora);
    return {
      output: await readFile(salida, "utf8"),
      log: consola.mock.calls.join("\n"),
    };
  }

  it("cuenta solo una carga ok desde las 12:00 UTC de hoy", async () => {
    const con = async (estado: string, fin: string) => {
      await client.query("UPDATE etl_runs SET status = $1, finished_at = $2", [
        estado,
        fin,
      ]);
      return (await correr(url)).output;
    };
    await expect(con("ok", "2026-11-28T12:30:00Z")).resolves.toBe("hay=true\n");
    await expect(con("ok", "2026-11-28T11:59:00Z")).resolves.toBe(
      "hay=false\n",
    );
    await expect(con("error", "2026-11-28T12:30:00Z")).resolves.toBe(
      "hay=false\n",
    );
  });

  it("antes de las 12:00 UTC no carga; desde las 12:00, sí", async () => {
    await client.query("UPDATE etl_runs SET status = 'error'");
    const antes = await correr(url, new Date("2026-11-28T11:59:59Z"));
    expect(antes.output).toBe("hay=true\n");
    expect(antes.log).toContain("Cron atrasado del día anterior: no se carga");
    await expect(
      correr(url, new Date("2026-11-28T12:00:00Z")),
    ).resolves.toMatchObject({ output: "hay=false\n" });
  });

  it("si no puede consultar, avisa sin la URL y deja cargar", async () => {
    const { output, log } = await correr(
      "postgres://radar:clave-secreta@localhost:1/radar",
    );
    expect(output).toBe("hay=false\n");
    expect(log).toContain("::warning::");
    expect(log).not.toMatch(/clave-secreta|localhost/);
  });
});
