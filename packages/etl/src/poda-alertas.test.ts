import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { podarAlertasPendientes } from "./poda";
import { conectar } from "./postgres";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(databaseUrl === undefined)("podarAlertasPendientes", () => {
  let client: Awaited<ReturnType<typeof conectar>>;

  beforeAll(async () => {
    client = await conectar(
      await crearBaseConFixture(databaseUrl!, "radar_poda_alertas_test"),
    );
  }, 120_000);

  afterAll(async () => {
    await client?.end();
  });

  const crear = async (nombre: string, dias: number, confirmado: boolean) => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO alertas (nombre, palabras, frecuencia, creada_en)
       VALUES ($1, '{cloro}', 'diaria', now() - make_interval(days => $2))
       RETURNING id`,
      [nombre, dias],
    );
    await client.query(
      `INSERT INTO alerta_destinatarios (alerta_id, email, estado, confirmado_en)
       VALUES ($1, 'a@example.com', $2, $3)`,
      // Una baja después de confirmar sigue contando como confirmado.
      [
        rows[0]!.id,
        confirmado ? "baja" : "pendiente",
        confirmado ? new Date() : null,
      ],
    );
  };

  it("borra solo las que nunca se confirmaron y tienen más de 7 días", async () => {
    await crear("vieja", 8, false);
    await crear("reciente", 6, false);
    await crear("confirmada", 8, true);
    await expect(podarAlertasPendientes(client)).resolves.toBe(1);
    const { rows } = await client.query<{ nombre: string; n: number }>(
      `SELECT a.nombre, count(d.id)::int AS n FROM alertas a
       JOIN alerta_destinatarios d ON d.alerta_id = a.id
       GROUP BY a.nombre ORDER BY a.nombre`,
    );
    expect(rows.map((f) => f.nombre)).toEqual(["confirmada", "reciente"]);
    const sueltos = await client.query(
      "SELECT count(*)::int AS n FROM alerta_destinatarios",
    );
    expect(sueltos.rows[0]).toEqual({ n: 2 });
  });

  it("quita los pendientes vencidos de una alerta con confirmados", async () => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO alertas (nombre, palabras, frecuencia)
       VALUES ('mixta', '{cloro}', 'diaria') RETURNING id`,
    );
    await client.query(
      `INSERT INTO alerta_destinatarios (alerta_id, email, estado, creado_en)
       SELECT $1, e, s, now() - make_interval(days => n)
       FROM (VALUES ('si@example.com', 'confirmado', 30),
         ('tarde@example.com', 'pendiente', 8),
         ('aun@example.com', 'pendiente', 6),
         ('fue@example.com', 'baja', 30)) AS v(e, s, n)`,
      [rows[0]!.id],
    );
    await podarAlertasPendientes(client);
    const quedan = await client.query<{ email: string }>(
      "SELECT email FROM alerta_destinatarios WHERE alerta_id = $1 ORDER BY 1",
      [rows[0]!.id],
    );
    expect(quedan.rows.map((f) => f.email)).toEqual([
      "aun@example.com",
      "fue@example.com",
      "si@example.com",
    ]);
  });
});
