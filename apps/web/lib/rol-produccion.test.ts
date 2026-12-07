import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { GET as salud } from "@/app/api/salud/route";
import { GET as tender } from "@/app/api/tenders/[nog]/route";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { conLoginRadarWeb, exigirPostgresLocal } from "../../../test/radar-web";
import { cerrarPool } from "./db";

const databaseUrl = process.env.DATABASE_URL;
const NOG = "25454005";

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar el rol de la web");
}
// Entra como radar_web con LOGIN temporal: solo contra el Postgres local.
exigirPostgresLocal(databaseUrl);

function pedirTender(): Promise<Response> {
  return tender(new Request(`http://localhost/api/tenders/${NOG}`), {
    params: Promise.resolve({ nog: NOG }),
  });
}

describe.skipIf(databaseUrl === undefined)(
  "en producción la web exige radar_web",
  () => {
    let url = "";

    beforeAll(async () => {
      url = await crearBaseConFixture(databaseUrl!, "radar_rol_test");
    }, 120_000);

    afterEach(async () => {
      await cerrarPool();
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });

    afterAll(() => {
      process.env.DATABASE_URL = databaseUrl;
    });

    it("con otro rol: salud 503 y los datos 500 genérico", async () => {
      vi.stubEnv("VERCEL_ENV", "production");
      vi.stubEnv("DATABASE_URL", url);
      const error = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);

      const respuesta = await salud();
      expect(respuesta.status).toBe(503);
      expect(await respuesta.json()).toEqual({ ok: false });

      const datos = await pedirTender();
      expect(datos.status).toBe(500);
      expect(datos.headers.get("cache-control")).toBe("no-store");
      expect(await datos.json()).toEqual({
        error: "No se pudo consultar la base",
      });

      const registrado = error.mock.calls.flat().join("\n");
      expect(registrado).toMatch(/no entró como radar_web/);
      expect(registrado).not.toContain(url);
      expect(registrado).not.toMatch(/radar:radar|postgres:\/\//);
    });

    it("sin VERCEL_ENV todo sigue igual con el mismo rol", async () => {
      vi.stubEnv("VERCEL_ENV", "");
      vi.stubEnv("DATABASE_URL", url);
      expect((await salud()).status).toBe(200);
      expect((await pedirTender()).status).toBe(200);
    });

    it("en producción entrando como radar_web pasa", async () => {
      await conLoginRadarWeb(url, async (urlWeb) => {
        vi.stubEnv("VERCEL_ENV", "production");
        vi.stubEnv("DATABASE_URL", urlWeb);
        try {
          expect((await salud()).status).toBe(200);
          expect((await pedirTender()).status).toBe(200);
        } finally {
          await cerrarPool();
        }
      });
    });
  },
);
