import { afterEach, describe, expect, it } from "vitest";
import { cerrarPool } from "@/lib/db";
import { responderSalud } from "@/lib/salud";
import { GET } from "./route";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar /api/salud");
}

describe("GET /api/salud", () => {
  afterEach(async () => {
    await cerrarPool();
    process.env.DATABASE_URL = databaseUrl;
  });

  it.skipIf(databaseUrl === undefined)(
    "con la base arriba: 200 {ok:true} y sin caché",
    async () => {
      const respuesta = await GET();
      expect(respuesta.status).toBe(200);
      expect(respuesta.headers.get("cache-control")).toBe("no-store");
      expect(await respuesta.json()).toEqual({ ok: true });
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
