import { Pool, type Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  TRAMOS,
  csvAnalisis,
  histogramaDias,
  leerAnalisis,
  opcionesAnalisis,
  opcionesDeBandeja,
  procesosAnalisis,
  resumenAnalisis,
  sugerir,
  vaciarCacheOpcionesAnalisis,
} from "@radar-guatecompras/core/analisis";
import { gruposCercanos } from "@radar-guatecompras/core/compras-cercanas";
import {
  buscarProcesos,
  existeNog,
  leerActualizacion,
  listarOpciones,
  obtenerFicha,
  vaciarCacheOpciones,
} from "@radar-guatecompras/core/consultas";
import { buscarAbiertas } from "@radar-guatecompras/core/oportunidades";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { enSerie } from "../../../test/en-serie";
import {
  cerrarLoginRadarWeb,
  conLoginRadarWeb,
  esPostgresLocal,
  exigirPostgresLocal,
} from "../../../test/radar-web";
import {
  aplicarMigraciones,
  directorioMigracionesPorDefecto,
} from "./migrar.js";
import { crearCliente } from "./postgres.js";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar los permisos");
}
// Antes de conectarse: contra Supabase tocaría el radar_web de producción.
exigirPostgresLocal(databaseUrl);

describe("esPostgresLocal", () => {
  it("acepta el Postgres local y el servicio de CI", () => {
    for (const url of [
      "postgres://radar:radar@localhost:5432/radar",
      "postgres://radar:radar@127.0.0.1:5432/radar",
      "postgres://radar:radar@[::1]:5432/radar",
      "postgres://radar:radar@postgres:5432/radar",
    ]) {
      expect(esPostgresLocal(url)).toBe(true);
    }
  });

  it("rechaza Supabase, poolers y otros hosts", () => {
    const pooler =
      "postgres://x:y@aws-0-us-east-1.pooler.supabase.com:6543/postgres";
    for (const url of [
      pooler,
      "postgres://x:y@db.abc.supabase.co:5432/postgres",
      "postgres://x:y@localhost:5432/postgres?host=pooler",
      "postgres://x:y@db.example.com:5432/radar",
      "no es una url",
    ]) {
      expect(esPostgresLocal(url)).toBe(false);
    }
    expect(() => exigirPostgresLocal(pooler)).toThrow(
      /solo corre contra el Postgres local o de CI/,
    );
  });
});

/** Mediodía del 24 nov 2026 en Guatemala, como en la bandeja. */
const AHORA = new Date("2026-11-24T12:00:00-06:00");
const NOG = "32366973";

describe.skipIf(databaseUrl === undefined)("rol radar_web", () => {
  let url = "";
  let client: Client;

  beforeAll(async () => {
    // Por si una corrida anterior murió con radar_web en LOGIN.
    await cerrarLoginRadarWeb(databaseUrl!);
    url = await crearBaseConFixture(databaseUrl!, "radar_permisos_test");
    client = crearCliente(url);
    await client.connect();
  }, 120_000);

  afterAll(async () => {
    if (client !== undefined) {
      await cerrarLoginRadarWeb(url);
      await client.end();
    }
  });

  it("la migración 0012 se puede correr dos veces", async () => {
    await client.query("RESET ROLE");
    await client.query(
      "DELETE FROM schema_migrations WHERE version = '0012_permisos.sql'",
    );
    const segunda = await aplicarMigraciones({
      databaseUrl: url,
      directorio: directorioMigracionesPorDefecto(),
    });
    expect(segunda).toEqual(["0012_permisos.sql"]);
    const tercera = await aplicarMigraciones({
      databaseUrl: url,
      directorio: directorioMigracionesPorDefecto(),
    });
    expect(tercera).toEqual([]);
  });

  it("el dueño sigue escribiendo y radar_web solo lee lo público", async () => {
    await client.query("RESET ROLE");
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO tenders (nog, ocid, source_month) VALUES (1, 'ocds-prueba', '2026-11')",
    );
    await client.query("ROLLBACK");

    await client.query("SET ROLE radar_web");
    const leidas = await client.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM tenders",
    );
    expect(leidas.rows[0]?.n).toBe(200);
    await expect(
      client.query(
        "INSERT INTO tenders (nog, ocid, source_month) VALUES (2, 'ocds-prueba', '2026-11')",
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      client.query("SELECT 1 FROM schema_migrations"),
    ).rejects.toMatchObject({ code: "42501" });

    // ALTER ROLE SET se aplica al entrar, no con SET ROLE. Postgres deja el
    // timeout de la sesión (el dueño) y guarda 15s en el rol.
    const enSesion = await client.query<{ statement_timeout: string }>(
      "SHOW statement_timeout",
    );
    expect(enSesion.rows[0]?.statement_timeout).toBe("0");
    await client.query("RESET ROLE");
    const guardado = await client.query<{ rolconfig: string[] | null }>(
      "SELECT rolconfig FROM pg_roles WHERE rolname = 'radar_web'",
    );
    expect(guardado.rows[0]?.rolconfig).toContain("statement_timeout=15s");
  });

  it("radar_web escribe en las tablas de alertas, sin borrar", async () => {
    await client.query("SET ROLE radar_web");
    const alerta = await client.query<{ id: string }>(
      "INSERT INTO alertas (nombre, palabras, frecuencia) VALUES ('x', '{x}', 'diaria') RETURNING id",
    );
    const id = alerta.rows[0]?.id;
    const destino = await client.query<{ id: string }>(
      "INSERT INTO alerta_destinatarios (alerta_id, email) VALUES ($1, 'a@example.com') RETURNING id",
      [id],
    );
    // alerta_envios es del envío programado: la web solo la lee.
    await client.query("SELECT * FROM alerta_envios");
    await expect(
      client.query(
        "INSERT INTO alerta_envios (alerta_id, nog) VALUES ($1, 1)",
        [id],
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await client.query(
      "INSERT INTO alerta_respuestas (alerta_id, nog, respuesta) VALUES ($1, 1, 'si')",
      [id],
    );
    await client.query(
      "INSERT INTO correo_registro (tipo, destinatario_id, estado) VALUES ('confirmar', $1, 'archivo')",
      [destino.rows[0]?.id],
    );
    for (const [tabla, columna] of [
      ["alertas", "nombre"],
      ["alerta_destinatarios", "email"],
      ["alerta_respuestas", "nog"],
      ["correo_registro", "estado"],
    ]) {
      const cambiadas = await client.query(
        `UPDATE ${tabla} SET ${columna} = ${columna}`,
      );
      expect(cambiadas.rowCount).toBe(1);
      await expect(client.query(`DELETE FROM ${tabla}`)).rejects.toMatchObject({
        code: "42501",
      });
    }
    await expect(
      client.query("UPDATE tenders SET title = title"),
    ).rejects.toMatchObject({ code: "42501" });
    await client.query("RESET ROLE");
  });

  it("al entrar como radar_web el timeout es 15s", async () => {
    await client.query("RESET ROLE");
    await conLoginRadarWeb(url, async (urlWeb) => {
      const web = crearCliente(urlWeb);
      try {
        await web.connect();
        const visto = await web.query<{ statement_timeout: string }>(
          "SHOW statement_timeout",
        );
        expect(visto.rows[0]?.statement_timeout).toBe("15s");
        const uno = await web.query<{ ok: number }>("SELECT 1 AS ok");
        expect(uno.rows[0]?.ok).toBe(1);
      } finally {
        await web.end();
      }
    });
  });

  it("las consultas de la web pasan con SET ROLE radar_web", async () => {
    await client.query("SET ROLE radar_web");
    await probarConsultasDeLaWeb(enSerie<Pool>(client));
  });

  it("la migración 0013 se puede correr dos veces", async () => {
    await client.query("RESET ROLE");
    await client.query(
      "DELETE FROM schema_migrations WHERE version = '0013_permisos_finos.sql'",
    );
    const segunda = await aplicarMigraciones({
      databaseUrl: url,
      directorio: directorioMigracionesPorDefecto(),
    });
    expect(segunda).toEqual(["0013_permisos_finos.sql"]);
    const tercera = await aplicarMigraciones({
      databaseUrl: url,
      directorio: directorioMigracionesPorDefecto(),
    });
    expect(tercera).toEqual([]);
  });

  it("al entrar como radar_web: search_path, sin CREATE, unaccent y consultas", async () => {
    await conLoginRadarWeb(url, async (urlWeb) => {
      const web = crearCliente(urlWeb);
      try {
        await web.connect();
        const ruta = await web.query<{ search_path: string }>(
          "SHOW search_path",
        );
        expect(ruta.rows[0]?.search_path).toBe("public");
        await expect(
          web.query("CREATE TABLE public.x (id int)"),
        ).rejects.toMatchObject({ code: "42501" });
        const sin = await web.query<{ s: string }>(
          "SELECT unaccent('canción') AS s",
        );
        expect(sin.rows[0]?.s).toBe("cancion");
        await probarConsultasDeLaWeb(enSerie<Pool>(web));
      } finally {
        await web.end();
      }
    });
  });

  // Al final: cambia el esquema de unaccent en esta base.
  it("con unaccent en extensions, la 0013 deja a radar_web buscando", async () => {
    await client.query("RESET ROLE");
    await client.query("CREATE SCHEMA IF NOT EXISTS extensions");
    await client.query("ALTER EXTENSION unaccent SET SCHEMA extensions");
    await client.query(
      "DELETE FROM schema_migrations WHERE version = '0013_permisos_finos.sql'",
    );
    await aplicarMigraciones({
      databaseUrl: url,
      directorio: directorioMigracionesPorDefecto(),
    });

    await conLoginRadarWeb(url, async (urlWeb) => {
      const web = crearCliente(urlWeb);
      try {
        await web.connect();
        const ruta = await web.query<{ search_path: string }>(
          "SHOW search_path",
        );
        expect(ruta.rows[0]?.search_path).toBe("public, extensions");
        const db = enSerie<Pool>(web);
        const busqueda = await buscarProcesos(db, {
          q: "camino",
          departamento: null,
          estado: null,
          modalidad: null,
          categoria: null,
          desde: null,
          hasta: null,
          soloAdjudicacion: false,
          pagina: 1,
          limit: 5,
        });
        expect(busqueda.total).toBeGreaterThan(0);
        const abiertas = await buscarAbiertas(db, {
          q: "servicio",
          pagina: 1,
          limit: 5,
          ahora: AHORA,
        });
        expect(abiertas.total).toBeGreaterThan(0);
        await probarConsultasDeLaWeb(db);
      } finally {
        await web.end();
      }
    });
  });
});

/** Las consultas reales de packages/core que usa la web. */
async function probarConsultasDeLaWeb(db: Pool): Promise<void> {
  const leido = leerAnalisis(new URLSearchParams());
  expect(leido.ok).toBe(true);
  if (!leido.ok) {
    throw new Error(leido.error);
  }
  const { filtros } = leido;

  vaciarCacheOpciones();
  const portada = await listarOpciones(db);
  expect(portada.departamentos.length).toBeGreaterThan(0);

  const busqueda = await buscarProcesos(db, {
    q: null,
    departamento: null,
    estado: null,
    modalidad: null,
    categoria: null,
    desde: null,
    hasta: null,
    soloAdjudicacion: false,
    pagina: 1,
    limit: 5,
  });
  expect(busqueda.total).toBeGreaterThan(0);

  expect(await existeNog(db, NOG)).toBe(true);
  expect(await obtenerFicha(db, NOG)).not.toBeNull();

  const resumen = await resumenAnalisis(db, filtros);
  expect(resumen.n).toBeGreaterThan(0);
  expect((await procesosAnalisis(db, filtros, 5)).filas.length).toBeGreaterThan(
    0,
  );
  expect(await histogramaDias(db, filtros)).toHaveLength(TRAMOS.length);

  const csv = csvAnalisis(db, filtros, "proceso", {
    corte: "24 nov 2026",
    filtros: "ninguno",
  });
  const primera = await csv.next();
  expect(primera.value).toContain("Radar Guatecompras");
  await csv.return(undefined);

  expect((await gruposCercanos(db, filtros, 0, 5)).grupos).toBeDefined();

  vaciarCacheOpcionesAnalisis();
  const opciones = await opcionesAnalisis(db);
  expect(opciones.entidades.length).toBeGreaterThan(0);
  expect(Array.isArray(sugerir(opciones.entidades, "a"))).toBe(true);
  expect(await opcionesDeBandeja(db, ["6-1"])).toMatchObject({
    rubros: opciones.rubros,
    unidades: [{ valor: "6-1" }],
  });

  expect(await leerActualizacion(db)).not.toBeNull();
  const salud = await db.query("SELECT 1 AS ok FROM tenders LIMIT 1");
  expect(salud.rows[0]?.ok).toBe(1);

  const abiertas = await buscarAbiertas(db, {
    pagina: 1,
    limit: 5,
    ahora: AHORA,
  });
  expect(abiertas.total).toBeGreaterThan(0);
}
