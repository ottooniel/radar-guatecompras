import { Client } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { cerrarPool } from "@/lib/db";
import { responderSalud } from "@/lib/salud";
import { crearBaseConFixture } from "../../../../../test/base-fixture";
import { GET } from "./route";

const databaseUrl = process.env.DATABASE_URL;
const ROL_SIN_LECTURA = "radar_sin_tenders";

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar /api/salud");
}

describe("GET /api/salud", () => {
  let urlConTenders = "";

  beforeAll(async () => {
    if (databaseUrl === undefined) {
      return;
    }
    urlConTenders = await baseConTenders(databaseUrl);
  }, 120_000);

  afterAll(async () => {
    await cerrarPool();
    if (databaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = databaseUrl;
    }
  });

  afterEach(async () => {
    await cerrarPool();
    if (databaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = databaseUrl;
    }
  });

  it.skipIf(databaseUrl === undefined)(
    "con la base arriba: 200 {ok:true} y sin caché",
    async () => {
      process.env.DATABASE_URL = urlConTenders;
      const respuesta = await GET();
      expect(respuesta.status).toBe(200);
      expect(respuesta.headers.get("cache-control")).toBe("no-store");
      expect(await respuesta.json()).toEqual({ ok: true });
    },
  );

  it.skipIf(databaseUrl === undefined)(
    "si el rol no puede leer tenders: 503",
    async () => {
      process.env.DATABASE_URL = await urlSinLectura(urlConTenders);
      const respuesta = await GET();
      expect(respuesta.status).toBe(503);
      expect(respuesta.headers.get("cache-control")).toBe("no-store");
      expect(await respuesta.json()).toEqual({ ok: false });
    },
  );

  it("con la base caída: 503 {ok:false}, sin detalles", async () => {
    process.env.DATABASE_URL = "postgres://radar:radar@127.0.0.1:1/radar";
    const respuesta = await GET();
    expect(respuesta.status).toBe(503);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");
    expect(await respuesta.text()).toBe('{"ok":false}');
  });

  it("si la consulta tarda más que la espera: 503", async () => {
    const respuesta = await responderSalud(() => new Promise(() => {}), 20);
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual({ ok: false });
  });
});

async function baseConTenders(url: string): Promise<string> {
  return crearBaseConFixture(url, "radar_salud_test");
}

/** Un rol que entra, pero no tiene SELECT sobre tenders. */
async function urlSinLectura(adminUrl: string): Promise<string> {
  const admin = new Client({ connectionString: adminUrl });
  const base = new URL(adminUrl).pathname.slice(1);
  await admin.connect();
  try {
    await admin.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_roles WHERE rolname = '${ROL_SIN_LECTURA}'
        ) THEN
          CREATE ROLE ${ROL_SIN_LECTURA} LOGIN PASSWORD 'radar-sin-tenders';
        END IF;
      EXCEPTION
        WHEN duplicate_object THEN
          NULL;
      END $$;
    `);
    await admin.query(
      `GRANT CONNECT ON DATABASE ${base} TO ${ROL_SIN_LECTURA}`,
    );
    await admin.query(`GRANT USAGE ON SCHEMA public TO ${ROL_SIN_LECTURA}`);
    await admin.query(
      `REVOKE ALL ON TABLE public.tenders FROM ${ROL_SIN_LECTURA}`,
    );
  } finally {
    await admin.end();
  }
  const destino = new URL(adminUrl);
  destino.username = ROL_SIN_LECTURA;
  destino.password = "radar-sin-tenders";
  return destino.toString();
}
