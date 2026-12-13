import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  bajaDesdeCorreo,
  pausarDesdeCorreo,
  responderCorreo,
} from "@/app/(v4)/alertas/acciones";
import LayoutBaja from "@/app/(v4)/alertas/baja/layout";
import PaginaBaja from "@/app/(v4)/alertas/baja/page";
import LayoutPausar from "@/app/(v4)/alertas/pausar/layout";
import PaginaPausar from "@/app/(v4)/alertas/pausar/page";
import LayoutRespuesta from "@/app/(v4)/alertas/respuesta/layout";
import PaginaRespuesta from "@/app/(v4)/alertas/respuesta/page";
import { GET, POST } from "@/app/api/alertas/baja/route";
import { firmar, type Proposito } from "@radar-guatecompras/core/tokens";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { cerrarPool, obtenerPool } from "./db";

const databaseUrl = process.env.DATABASE_URL;
const SECRETO = "secreto-de-prueba-de-mas-de-32-caracteres";

const html = async (pagina: Promise<ReactNode>) => {
  const nodo = await pagina;
  return isValidElement(nodo) ? renderToStaticMarkup(nodo) : "";
};
const consulta = (datos: Record<string, string>) => ({
  searchParams: Promise.resolve(datos),
});
const formulario = (datos: Record<string, string>) => {
  const salida = new FormData();
  for (const [k, v] of Object.entries(datos)) {
    salida.set(k, v);
  }
  return salida;
};
const token = (proposito: Proposito, id: string, version = 0) =>
  firmar(SECRETO, proposito, id, new Date(), version);
const unClic = (t: string) =>
  POST(
    new Request(`http://localhost/api/alertas/baja?t=${t}`, {
      method: "POST",
      body: "List-Unsubscribe=One-Click",
    }),
  );

describe.skipIf(databaseUrl === undefined)("enlaces del correo", () => {
  let alerta = "";
  let creador = "";
  let otro = "";
  let nog = "";

  beforeAll(async () => {
    vi.stubEnv(
      "DATABASE_URL",
      await crearBaseConFixture(databaseUrl!, "radar_respuestas_test"),
    );
    vi.stubEnv("ALERTAS_SECRETO", SECRETO);
    // Funcionan con las alertas apagadas.
    vi.stubEnv("ALERTAS_ABIERTAS", undefined);
    const db = obtenerPool();
    alerta = (
      await db.query<{ id: string }>(
        `INSERT INTO alertas (nombre, palabras, frecuencia, estado)
         VALUES ('cloro', '{cloro}', 'diaria', 'activa') RETURNING id`,
      )
    ).rows[0]!.id;
    const destinatarios = await db.query<{ id: string }>(
      `INSERT INTO alerta_destinatarios (alerta_id, email, estado)
       VALUES ($1, 'a@example.com', 'confirmado'),
         ($1, 'b@example.com', 'confirmado')
       RETURNING id`,
      [alerta],
    );
    [creador, otro] = destinatarios.rows.map((f) => f.id) as [string, string];
    nog = (
      await db.query<{ nog: string }>(
        "SELECT nog::text AS nog FROM tenders WHERE tipo_numero = 'NOG' LIMIT 1",
      )
    ).rows[0]!.nog;
    await db.query(
      "INSERT INTO alerta_envios (alerta_id, nog) VALUES ($1, $2)",
      [alerta, nog],
    );
  }, 120_000);

  afterAll(async () => {
    await cerrarPool();
    vi.unstubAllEnvs();
  });

  const estado = async () =>
    (
      await obtenerPool().query(
        `SELECT a.estado, a.pausada_hasta IS NOT NULL AS pausada,
           (SELECT count(*)::int FROM alerta_respuestas) AS respuestas,
           (SELECT count(*)::int FROM alerta_destinatarios
             WHERE estado = 'baja') AS bajas
         FROM alertas a`,
      )
    ).rows[0];
  const INTACTA = {
    estado: "activa",
    pausada: false,
    respuestas: 0,
    bajas: 0,
  };

  it("el marco no avisa de datos atrasados, aunque lo estén", async () => {
    await obtenerPool().query(
      "UPDATE etl_runs SET finished_at = '2026-11-01T03:30:00-06:00'",
    );
    for (const Layout of [LayoutBaja, LayoutPausar, LayoutRespuesta]) {
      const marco = await Layout({ children: null });
      expect(marco.props).toMatchObject({ atrasada: false });
      expect(marco.props.actualizacion).not.toBeNull();
    }
  });

  it("abrir las páginas no cambia nada", async () => {
    await expect(
      html(
        PaginaRespuesta(
          consulta({ t: token("responder", creador), nog, r: "si" }),
        ),
      ),
    ).resolves.toContain("Sí, me sirve");
    await expect(
      html(PaginaPausar(consulta({ t: token("pausar", alerta, 1) }))),
    ).resolves.toContain("¿Pausar esta alerta una semana?");
    await expect(
      html(PaginaBaja(consulta({ t: token("baja", creador) }))),
    ).resolves.toContain("a•••@example.com");
    expect(
      GET(new Request("http://localhost/api/alertas/baja?t=x")).status,
    ).toBe(303);
    expect(await estado()).toEqual(INTACTA);
  });

  it("token de otro propósito, alterado o de versión vieja: página amable", async () => {
    const malos = [
      token("ver", alerta, 1),
      `${token("pausar", alerta, 1)}x`,
      "basura",
      "",
    ];
    for (const t of [...malos, token("pausar", alerta, 0)]) {
      await expect(html(PaginaPausar(consulta({ t })))).resolves.toContain(
        "Este enlace ya no sirve",
      );
      await expect(
        pausarDesdeCorreo(null, formulario({ t })),
      ).resolves.toHaveProperty("error");
    }
    for (const t of malos) {
      await expect(html(PaginaBaja(consulta({ t })))).resolves.toContain(
        "Este enlace ya no sirve",
      );
      await expect(
        html(PaginaRespuesta(consulta({ t, nog, r: "si" }))),
      ).resolves.toContain("Este enlace ya no sirve");
      await expect(
        responderCorreo(null, formulario({ t, nog, r: "si" })),
      ).resolves.toHaveProperty("error");
      await expect(
        bajaDesdeCorreo(null, formulario({ t })),
      ).resolves.toHaveProperty("error");
      expect((await unClic(t)).status).toBe(400);
    }
    expect(await estado()).toEqual(INTACTA);
  });

  it("registra la respuesta del destinatario", async () => {
    const t = token("responder", otro);
    await expect(
      responderCorreo(null, formulario({ t, nog, r: "no" })),
    ).resolves.toMatchObject({ titulo: "Gracias." });
    const { rows } = await obtenerPool().query(
      "SELECT destinatario_id, respuesta, nog::text AS nog FROM alerta_respuestas",
    );
    expect(rows).toEqual([{ destinatario_id: otro, respuesta: "no", nog }]);
  });

  it("solo responde quien sigue y por una compra que se le mandó", async () => {
    const db = obtenerPool();
    const t = token("responder", otro);
    const rechaza = async (compra: string) => {
      await expect(
        html(PaginaRespuesta(consulta({ t, nog: compra, r: "si" }))),
      ).resolves.toContain("Este enlace ya no sirve");
      await expect(
        responderCorreo(null, formulario({ t, nog: compra, r: "si" })),
      ).resolves.toHaveProperty("error");
    };
    await rechaza("1");
    await db.query(
      "UPDATE alerta_destinatarios SET estado = 'baja' WHERE id = $1",
      [otro],
    );
    await rechaza(nog);
    await db.query(
      "UPDATE alerta_destinatarios SET estado = 'confirmado' WHERE id = $1",
      [otro],
    );
    const { rows } = await db.query("SELECT respuesta FROM alerta_respuestas");
    expect(rows).toEqual([{ respuesta: "no" }]);
  });

  it("pausa 7 días con el token vigente", async () => {
    await expect(
      pausarDesdeCorreo(null, formulario({ t: token("pausar", alerta, 1) })),
    ).resolves.toMatchObject({ estado: { texto: "Pausada" } });
    expect(await estado()).toMatchObject({ estado: "pausada", pausada: true });
  });

  it("sin confirmados pero con un pendiente, la alerta queda pendiente", async () => {
    const db = obtenerPool();
    const { rows } = await db.query<{ id: string; alerta: string }>(
      `WITH a AS (
         INSERT INTO alertas (nombre, palabras, frecuencia, estado)
         VALUES ('otra', '{cloro}', 'diaria', 'activa') RETURNING id
       )
       INSERT INTO alerta_destinatarios (alerta_id, email, estado)
       SELECT a.id, e, s FROM a, (VALUES ('c@example.com', 'confirmado'),
         ('d@example.com', 'pendiente')) AS v(e, s)
       RETURNING id, alerta_id AS alerta, estado`,
    );
    await unClic(token("baja", rows[0]!.id));
    const despues = await db.query("SELECT estado FROM alertas WHERE id = $1", [
      rows[0]!.alerta,
    ]);
    expect(despues.rows).toEqual([{ estado: "pendiente" }]);
    await db.query("DELETE FROM alertas WHERE id = $1", [rows[0]!.alerta]);
  });

  it("baja de un clic; la última deja la alerta en baja", async () => {
    const respuesta = await unClic(token("baja", otro));
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");
    expect((await unClic(token("baja", otro))).status).toBe(200);
    expect(await estado()).toMatchObject({ estado: "pausada", bajas: 1 });

    await expect(
      bajaDesdeCorreo(null, formulario({ t: token("baja", creador) })),
    ).resolves.toMatchObject({
      titulo: "Ya no te escribiremos sobre esta alerta.",
    });
    expect(await estado()).toMatchObject({ estado: "baja", bajas: 2 });
  });
});
