import { Pool } from "pg";
import { it, expect } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { cifrasTablero } from "./tablero-analisis";
import { UNIVERSO } from "./analisis";

it.skipIf(!process.env.DATABASE_URL)(
  "coinciden los meses publicados y los repartos con y sin modalidad",
  async () => {
    const db = new Pool({
      connectionString: await crearBaseConFixture(
        process.env.DATABASE_URL!,
        "radar_tablero_test",
      ),
    });
    try {
      const total = await cifrasTablero(db);
      expect(total.meses.length).toBeGreaterThan(0);
      for (const modalidad of [
        null,
        total.modalidades.find((m) => m.clave)?.clave ?? null,
      ]) {
        const datos = await cifrasTablero(db, modalidad);
        const { rows } = await db.query(
          `SELECT to_char(fecha_adjudicacion AT TIME ZONE 'America/Guatemala','YYYY-MM') mes,count(*)::int n FROM tenders t WHERE ${UNIVERSO} AND ($1::text IS NULL OR method_detail=$1) GROUP BY 1 ORDER BY 1`,
          [modalidad],
        );
        expect(datos.meses.map(({ mes, n }) => ({ mes, n }))).toEqual(rows);
        for (const reparto of [datos.modalidades, datos.ofertas])
          expect(reparto.reduce((s, r) => s + r.n, 0)).toBe(
            rows.reduce((s, r) => s + r.n, 0),
          );
      }
    } finally {
      await db.end();
    }
  },
  120000,
);
