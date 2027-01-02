import { describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { CANDADO_MIGRAR, conCandado } from "../../../test/radar-web";
import { crearCliente } from "./postgres.js";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar las migraciones");
}

const BASE = "radar_candado_test";

describe.skipIf(databaseUrl === undefined)("migrar bases de prueba", () => {
  // #142: con 9 o más bases en la 0012 a la vez salía «tuple concurrently
  // updated». Aquí otra preparación tiene el turno y esta debe esperarlo.
  it("la migración que cambia el rol espera su turno y lo retiene; las anteriores no", async () => {
    const url = new URL(databaseUrl!);
    // Para reconocer sus conexiones entre las de los demás archivos.
    url.searchParams.set("application_name", BASE);
    const clientes: ReturnType<typeof crearCliente>[] = [];
    const entrar = async (destino: string) => {
      const client = crearCliente(destino);
      clientes.push(client);
      await client.connect();
      return client;
    };
    let preparada = Promise.resolve("");
    let termino = false;
    try {
      const admin = await entrar(databaseUrl!);
      const esperando = (tipo: "advisory" | "relation") =>
        expect
          .poll(
            async () => {
              const { rows } = await admin.query<{ n: number }>(
                `SELECT count(*)::int AS n FROM pg_stat_activity
               WHERE application_name = $1 AND wait_event = $2`,
                [BASE, tipo],
              );
              return termino ? "terminó sin esperar" : rows[0]?.n;
            },
            { timeout: 50_000 },
          )
          .toBe(1);

      const client = await conCandado(
        databaseUrl!,
        CANDADO_MIGRAR,
        async () => {
          preparada = crearBaseConFixture(url.toString(), BASE).finally(
            () => (termino = true),
          );
          await esperando("advisory");
          const client = await entrar(
            new URL(`/${BASE}`, databaseUrl!).toString(),
          );
          const { rows } = await client.query<{ ultima: string }>(
            "SELECT max(version) AS ultima FROM schema_migrations",
          );
          expect(rows[0]?.ultima).toBe("0011_compras_cercanas.sql");
          // Detiene la 0012 a la mitad cuando le toque.
          await client.query("BEGIN; LOCK TABLE items IN ACCESS SHARE MODE");
          return client;
        },
      );

      await esperando("relation");
      const candados = await admin.query<{ objid: number }>(
        `SELECT l.objid::int AS objid FROM pg_locks l
       JOIN pg_stat_activity a USING (pid)
       WHERE a.application_name = $1 AND l.locktype = 'advisory' AND l.granted`,
        [BASE],
      );
      expect(candados.rows).toEqual([{ objid: CANDADO_MIGRAR }]);
      await client.query("COMMIT");

      await preparada;
      const { rows } = await client.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM tenders",
      );
      expect(rows[0]?.n).toBe(200);
    } finally {
      // Si algo falló, al cerrar se suelta la tabla y la preparación termina:
      // no deja esperando a los demás archivos.
      await Promise.all(clientes.map((client) => client.end()));
      await Promise.allSettled([preparada]);
    }
  }, 120_000);

  it("si la acción falla, el candado queda libre", async () => {
    await expect(
      conCandado(databaseUrl!, CANDADO_MIGRAR, () =>
        Promise.reject(new Error("falló la migración")),
      ),
    ).rejects.toThrow("falló la migración");
    await conCandado(databaseUrl!, CANDADO_MIGRAR, () => Promise.resolve());
  }, 60_000);
});
