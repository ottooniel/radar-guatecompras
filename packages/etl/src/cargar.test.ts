import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aplanarOcds } from "./aplanar.js";
import {
  actualizarBusqueda,
  actualizarBusquedaConDatosPersonales,
  cargarOcds,
  mesesParaCargar,
} from "./cargar.js";
import { derivarProcesos } from "./derivar.js";
import { guardarManifest } from "./manifest.js";
import {
  aplicarMigraciones,
  directorioMigracionesPorDefecto,
} from "./migrar.js";
import { MESES_CONSERVADOS, podarYActualizarBuyers } from "./poda.js";
import { crearCliente } from "./postgres.js";
import { directorioOcds, rutaManifest } from "./rutas.js";

if (process.env.CI === "true" && (process.env.DATABASE_URL ?? "") === "") {
  throw new Error(
    "En CI hace falta DATABASE_URL para probar la carga contra Postgres",
  );
}

const databaseUrl = process.env.DATABASE_URL;
const fixture = fileURLToPath(
  new URL("../test/fixtures/2026-11-muestra.json", import.meta.url),
);

describe.skipIf(databaseUrl === undefined)("carga contra Postgres", () => {
  let url = "";
  let raiz = "";
  let client: Client | undefined;

  beforeAll(async () => {
    if (databaseUrl === undefined) {
      return;
    }
    url = await urlDePrueba(databaseUrl);
    await aplicarMigraciones({
      databaseUrl: url,
      directorio: directorioMigracionesPorDefecto(),
    });
    client = crearCliente(url);
    await client.connect();
    await client.query(`
      TRUNCATE TABLE
        tenders,
        items,
        awards,
        buyers,
        etl_runs
      RESTART IDENTITY CASCADE
    `);

    raiz = await mkdtemp(join(tmpdir(), "radar-carga-"));
    await aplanarOcds({
      jsonPath: fixture,
      salidaDir: directorioOcds(raiz, {
        anio: 2026,
        mes: 11,
        clave: "2026-11",
      }),
      sourceMonth: "2026-11",
    });
    await guardarManifest(rutaManifest(raiz), {
      meses: {
        "2026-11": {
          sha256: "ab".repeat(32),
          records: 200,
          procesado_en: "2026-11-24T00:00:00.000Z",
        },
      },
    });
    await escribirParquetBasura(raiz);
    await cargarOcds({
      raiz,
      databaseUrl: url,
      desde: "2026-11",
      hasta: "2026-11",
      log: () => undefined,
    });
  }, 120_000);

  afterAll(async () => {
    if (client !== undefined) {
      await client.end();
    }
    if (raiz !== "") {
      await rm(raiz, { recursive: true, force: true });
    }
  });

  function db(): Client {
    if (client === undefined) {
      throw new Error("Postgres de prueba no conectado");
    }
    return client;
  }

  it("avisa sin fallar si las vigentes recientes vienen sin cierre publicado", async () => {
    const cargar = async (ahora: string) => {
      const mensajes: string[] = [];
      const { cierrePublicado } = await cargarOcds({
        raiz,
        databaseUrl: url,
        desde: "2026-11",
        hasta: "2026-11",
        log: (m) => mensajes.push(m),
        ahora: new Date(ahora),
      });
      return {
        ...cierrePublicado,
        linea: mensajes.find((m) => m.includes("Cierre publicado:")),
      };
    };
    // En noviembre ninguna vigente lo traía.
    const nov = await cargar("2026-11-24T12:00:00-06:00");
    expect(nov.vigentes).toBeGreaterThan(0);
    expect(nov.sinFecha).toBe(nov.vigentes);
    expect(nov.linea).toMatch(/Aviso: .*\(100 %\)/);
    // Sin vigentes recientes no hay de qué avisar.
    const despues = await cargar("2027-02-01T12:00:00-06:00");
    expect(despues.vigentes).toBe(0);
    expect(despues.linea).not.toContain("Aviso");
  });

  it("la segunda carga del mismo mes no reescribe filas y un NOG cambiado sí", async () => {
    const cargar = (desde: string): Promise<unknown> =>
      cargarOcds({
        raiz: desde,
        databaseUrl: url,
        desde: "2026-11",
        hasta: "2026-11",
        log: () => undefined,
      });
    const antes = await versionesFilas(db());
    const contenido = await huellaContenido(db());
    await cargar(raiz);
    // Misma versión (xmin) de cada fila de tenders y mismo id y xmin de cada
    // hija: nada se borró, insertó ni actualizó.
    expect(await versionesFilas(db())).toEqual(antes);
    expect(await huellaContenido(db())).toBe(contenido);

    // Copia del fixture con el NOG 29921414 cambiado: título y cantidad.
    const nog = "29921414";
    const json = JSON.parse(await readFile(fixture, "utf8")) as {
      records: { compiledRelease: Record<string, unknown> }[];
    };
    const record = json.records.find((r) =>
      JSON.stringify(r.compiledRelease).includes(nog),
    );
    const tender = record?.compiledRelease.tender as
      { title: string; items: { quantity: number }[] } | undefined;
    if (tender?.items[0] === undefined) {
      throw new Error(`El fixture no trae el NOG ${nog} con ítems`);
    }
    tender.title += " (cambiado)";
    tender.items[0].quantity += 1;
    const otra = await mkdtemp(join(tmpdir(), "radar-cambiado-"));
    try {
      const jsonPath = join(otra, "cambiado.json");
      await writeFile(jsonPath, JSON.stringify(json));
      await aplanarOcds({
        jsonPath,
        salidaDir: directorioOcds(otra, {
          anio: 2026,
          mes: 11,
          clave: "2026-11",
        }),
        sourceMonth: "2026-11",
      });
      await guardarManifest(rutaManifest(otra), {
        meses: {
          "2026-11": {
            sha256: "cd".repeat(32),
            records: 200,
            procesado_en: "2026-11-24T00:00:00.000Z",
          },
        },
      });
      await cargar(otra);
    } finally {
      await rm(otra, { recursive: true, force: true });
    }
    const despues = await versionesFilas(db());
    const nuevas = despues.filter((v) => !antes.includes(v));
    const idas = antes.filter((v) => !despues.includes(v));
    expect(new Set([...nuevas, ...idas].map((v) => v.split(":")[1]))).toEqual(
      new Set([nog]),
    );
    expect(nuevas.some((v) => v.startsWith("tenders:"))).toBe(true);
    expect(nuevas.some((v) => v.startsWith("items:"))).toBe(true);
    expect(nuevas.some((v) => v.startsWith("bids:"))).toBe(true);

    // De vuelta al fixture original, el contenido queda como antes.
    await cargar(raiz);
    expect(await huellaContenido(db())).toBe(contenido);
  }, 60_000);

  it("al final pasa VACUUM (ANALYZE) por tenders, items, awards, bids y compras_cercanas", async () => {
    // La base de prueba se reutiliza: cuenta solo el vacuum de esta carga.
    const inicio = await db().query<{ t: Date }>("SELECT now() AS t");
    await cargarOcds({
      raiz,
      databaseUrl: url,
      desde: "2026-11",
      hasta: "2026-11",
      log: () => undefined,
    });
    const { rows } = await db().query<{ relname: string }>(
      `SELECT relname FROM pg_stat_user_tables
       WHERE schemaname = 'public'
         AND last_vacuum >= $1 AND last_analyze >= $1
       ORDER BY relname`,
      [inicio.rows[0]?.t],
    );
    expect(rows.map((r) => r.relname)).toEqual([
      "awards",
      "bids",
      "compras_cercanas",
      "items",
      "tenders",
    ]);
  }, 60_000);

  it("al final borra el registro de correos de más de 90 días", async () => {
    await db().query(`
      INSERT INTO correo_registro (tipo, estado, detalle, en) VALUES
        ('confirmar', 'archivo', 'viejo', now() - interval '91 days'),
        ('confirmar', 'archivo', 'reciente', now() - interval '89 days')
    `);
    await cargarOcds({
      raiz,
      databaseUrl: url,
      desde: "2026-11",
      hasta: "2026-11",
      log: () => undefined,
    });
    const { rows } = await db().query("SELECT detalle FROM correo_registro");
    expect(rows).toEqual([{ detalle: "reciente" }]);
    await db().query("DELETE FROM correo_registro");
  }, 60_000);

  it("carga todas las ofertas y no guarda las versiones", async () => {
    expect(await conteos(db())).toMatchObject({ bids: 231 });
    const temporal = await db().query(
      "SELECT to_regclass('public.tender_events') IS NULL AS sin_tabla",
    );
    expect(temporal.rows[0]).toEqual({ sin_tabla: true });
    const ofertas = await db().query<{
      n: number;
      minimo: string;
      maximo: string;
    }>(`
      SELECT count(*)::int AS n, min(amount_gtq)::text AS minimo, max(amount_gtq)::text AS maximo
      FROM bids WHERE nog = 31875637
    `);
    expect(ofertas.rows[0]).toEqual({
      n: 2,
      minimo: "866250.00",
      maximo: "877500.00",
    });
  });

  it("deduce el cierre de la versión que sigue a la última oferta", async () => {
    // NOG 29921414: ofertas hasta el 11 nov 22:20, versiones el 12 nov 09:19
    // y después. tender_end trae otra cosa y no se usa.
    const fila = await db().query<{
      cierre: string;
      regla: string;
      dias_abierta: number;
      dias_evaluacion: number;
      n_ofertas: number;
      minimo: string;
      maximo: string;
      categoria: string;
    }>(`
      SELECT
        to_char(cierre_ofertas AT TIME ZONE 'America/Guatemala', 'YYYY-MM-DD HH24:MI') AS cierre,
        cierre_regla AS regla,
        dias_abierta,
        dias_evaluacion,
        n_ofertas,
        oferta_min_gtq::text AS minimo,
        oferta_max_gtq::text AS maximo,
        categoria_aprox AS categoria
      FROM tenders WHERE nog = 29921414
    `);
    expect(fila.rows[0]).toEqual({
      cierre: "2026-11-12 09:19",
      regla: "version_tras_ultima_oferta",
      dias_abierta: 2,
      dias_evaluacion: 5,
      n_ofertas: 5,
      minimo: "13200.00",
      maximo: "84000.00",
      categoria: "Salud e insumos hospitalarios",
    });
  });

  it("derivar tolera llamadas repetidas y NOG duplicados", async () => {
    const nog = "29921414";
    const leer = async (): Promise<unknown> => {
      const fila = await db().query(
        `SELECT cierre_ofertas, cierre_regla, fecha_adjudicacion, dias_abierta,
                dias_evaluacion, n_ofertas, oferta_min_gtq, oferta_max_gtq,
                categoria_aprox
         FROM tenders WHERE nog = $1`,
        [nog],
      );
      return fila.rows;
    };
    const esperado = await leer();
    expect(esperado).toMatchObject([
      { dias_abierta: 2, dias_evaluacion: 5, n_ofertas: 5 },
    ]);

    await db().query("BEGIN");
    try {
      await db().query(
        "CREATE TEMP TABLE tender_events (nog bigint, release_date timestamptz) ON COMMIT DROP",
      );
      await db().query(
        "INSERT INTO tender_events SELECT nog, cierre_ofertas FROM tenders WHERE nog = $1",
        [nog],
      );
      for (let vez = 1; vez <= 2; vez += 1) {
        // Se vacían para comprobar que cada llamada las vuelve a escribir.
        await db().query(
          `UPDATE tenders
           SET cierre_ofertas = NULL, cierre_regla = NULL,
               fecha_adjudicacion = NULL, dias_abierta = NULL,
               dias_evaluacion = NULL, n_ofertas = NULL,
               oferta_min_gtq = NULL, oferta_max_gtq = NULL,
               categoria_aprox = NULL
           WHERE nog = $1`,
          [nog],
        );
        await derivarProcesos(db(), [nog, nog]);
        expect(await leer()).toEqual(esperado);
      }
    } finally {
      await db().query("ROLLBACK");
    }
  });

  it("no inventa cierre en vigentes, sin ofertas ni fuera de concurso", async () => {
    const r = await db().query<{ status_detail: string; con_cierre: number }>(`
      SELECT status_detail, count(cierre_ofertas)::int AS con_cierre
      FROM tenders
      WHERE status_detail = 'Vigente' OR n_ofertas = 0
      GROUP BY status_detail
    `);
    expect(r.rows.length).toBeGreaterThan(0);
    for (const fila of r.rows) {
      expect(fila.con_cierre).toBe(0);
    }
    const excepcion = await db().query<{ n: number; con_cierre: number }>(`
      SELECT count(*) FILTER (WHERE n_ofertas > 0)::int AS n,
             count(cierre_ofertas)::int AS con_cierre
      FROM tenders
      WHERE method_detail = 'Procedimientos regulados por el artículo 54 LCE'
    `);
    expect(excepcion.rows[0]).toEqual({ n: 6, con_cierre: 0 });
    const negativos = await db().query(
      "SELECT 1 FROM tenders WHERE dias_abierta < 0 OR dias_evaluacion < 0",
    );
    expect(negativos.rowCount).toBe(0);
  });

  it("calcula el plazo habitual por unidad y modalidad", async () => {
    const plazo = await db().query<{
      n: number;
      mediana: string;
      p25: string;
      p75: string;
    }>(`
      SELECT n, mediana::text, p25::text, p75::text
      FROM plazos_habituales
      WHERE unit_gcuc = '52-154'
        AND method_detail = 'Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)'
        AND metrica = 'abierta'
    `);
    expect(plazo.rows[0]).toEqual({
      n: 18,
      mediana: "4.0",
      p25: "4.0",
      p75: "5.0",
    });
    const total = await db().query<{ n: number }>(
      "SELECT count(*)::int AS n FROM plazos_habituales",
    );
    expect(total.rows[0]?.n).toBeGreaterThan(0);
  });

  it("ignora el Parquet basura de mes=11.tmp-x y mes=11.old-x", async () => {
    const conteo = await conteos(db());
    expect(conteo.tenders).toBe(200);
    expect(conteo.items).toBe(546);
    expect(conteo.awards).toBe(44);
    await cargarOcds({
      raiz,
      databaseUrl: url,
      desde: "2026-11",
      hasta: "2026-11",
      log: () => undefined,
    });
    expect(await conteos(db())).toMatchObject({
      tenders: 200,
      items: 546,
      awards: 44,
    });
  });

  it("no carga si falta una migración y pide pnpm migrate", async () => {
    await db().query(
      "DELETE FROM schema_migrations WHERE version = '0007_analisis_proceso.sql'",
    );
    try {
      await expect(
        cargarOcds({
          raiz,
          databaseUrl: url,
          desde: "2026-11",
          hasta: "2026-11",
          log: () => undefined,
        }),
      ).rejects.toThrow(
        "Faltan migraciones: 0007_analisis_proceso.sql. Corre pnpm migrate.",
      );
    } finally {
      await db().query(
        "INSERT INTO schema_migrations (version) VALUES ('0007_analisis_proceso.sql')",
      );
    }
  });

  it("aplica cada migración una sola vez", async () => {
    const segunda = await aplicarMigraciones({
      databaseUrl: url,
      directorio: directorioMigracionesPorDefecto(),
    });
    expect(segunda).toEqual([]);
    const versiones = await db().query<{ version: string }>(
      "SELECT version FROM schema_migrations ORDER BY version",
    );
    expect(versiones.rows.map((fila) => fila.version)).toEqual([
      "0001_inicial.sql",
      "0002_unaccent.sql",
      "0003_etl_v2.sql",
      "0004_parecidas_idx.sql",
      "0005_portada_idx.sql",
      "0006_comprador_modalidad_idx.sql",
      "0007_analisis_proceso.sql",
      "0008_analisis_explorar.sql",
      "0009_indices_espacio.sql",
      "0010_analisis_csv.sql",
      "0011_compras_cercanas.sql",
      "0012_permisos.sql",
      "0013_permisos_finos.sql",
      "0014_alertas.sql",
      "0015_items_producto_idx.sql",
      "0016_parecidas_cubre_idx.sql",
    ]);
  });

  it("carga la muestra real y la segunda pasada deja los mismos conteos", async () => {
    const primero = await conteos(db());
    expect(primero).toMatchObject({
      tenders: 200,
      items: 546,
      awards: 44,
      etl_runs: 1,
    });
    expect(primero.buyers).toBeGreaterThan(0);

    const corrida = await db().query<{
      month: string;
      sha: string;
      rows: number;
      status: string;
    }>("SELECT month, sha, rows, status FROM etl_runs");
    expect(corrida.rows).toEqual([
      {
        month: "2026-11",
        sha: "ab".repeat(32),
        rows: 200,
        status: "ok",
      },
    ]);

    await db().query(
      `INSERT INTO items (nog, item_id, description) VALUES (32366973, 'extra', 'huérfano')`,
    );
    await cargarOcds({
      raiz,
      databaseUrl: url,
      desde: "2026-11",
      hasta: "2026-11",
      log: () => undefined,
    });

    expect(await conteos(db())).toEqual(primero);
    const huerfano = await db().query(
      "SELECT 1 FROM items WHERE item_id = 'extra'",
    );
    expect(huerfano.rowCount).toBe(0);
  });

  it("conserva monto, fecha, segmento y deja embedding en null", async () => {
    const tender = await db().query<{
      publicado_ok: boolean;
      buyer_nit: string;
      buyer_name: string;
      department: string;
      sin_cierre: boolean;
    }>(`
      SELECT
        date_published = TIMESTAMPTZ '2026-11-02T18:19:50-06:00' AS publicado_ok,
        buyer_nit,
        buyer_name,
        department,
        tender_end IS NULL AS sin_cierre
      FROM tenders
      WHERE nog = 32366973
    `);
    expect(tender.rows[0]).toEqual({
      publicado_ok: true,
      buyer_nit: "6295355",
      buyer_name: "MUNICIPALIDAD DE PURULHA, BAJA VERAPAZ",
      department: "BAJA VERAPAZ",
      sin_cierre: true,
    });

    const item = await db().query<{
      unspsc: string;
      segment: string;
      family: string;
      quantity: string;
    }>(`
      SELECT unspsc,
             unspsc_segment AS segment,
             unspsc_family AS family,
             quantity::text AS quantity
      FROM items
      WHERE nog = 32366973
    `);
    expect(item.rows[0]).toEqual({
      unspsc: "72141103",
      segment: "72",
      family: "7214",
      quantity: "2940.0000",
    });

    const award = await db().query<{ amount: string }>(
      "SELECT amount_gtq::text AS amount FROM awards WHERE nog = 32552718",
    );
    expect(award.rows[0]?.amount).toBe("2031.68");

    const embedding = await db().query<{ n: number }>(
      "SELECT count(*)::int AS n FROM tenders WHERE embedding IS NOT NULL",
    );
    expect(embedding.rows[0]?.n).toBe(0);
    const tipo = await db().query<{ tipo: string }>(`
      SELECT format_type(a.atttypid, a.atttypmod) AS tipo
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      WHERE c.relname = 'tenders' AND a.attname = 'embedding'
    `);
    expect(tipo.rows[0]?.tipo).toBe("halfvec(512)");
    const hnsw = await db().query(
      "SELECT 1 FROM pg_indexes WHERE tablename = 'tenders' AND indexdef ILIKE '%hnsw%'",
    );
    expect(hnsw.rowCount).toBe(0);
    // Desde la migración 0003 las ofertas sí van a Postgres; parties sigue
    // solo en Parquet.
    const tablas = await db().query<{
      bids: string | null;
      parties: string | null;
    }>(
      "SELECT to_regclass('public.bids')::text AS bids, to_regclass('public.parties')::text AS parties",
    );
    expect(tablas.rows[0]).toEqual({ bids: "bids", parties: null });
  });

  it("busca por el título y, con unaccent, por diésel acentuado", async () => {
    const camino = await db().query<{ n: number }>(`
      SELECT count(*)::int AS n
      FROM tenders
      WHERE nog = 32366973
        AND search @@ websearch_to_tsquery('spanish', unaccent('camino'))
    `);
    expect(camino.rows[0]?.n).toBe(1);

    const sinVector = await db().query<{ n: number }>(
      "SELECT count(*)::int AS n FROM tenders WHERE search IS NULL",
    );
    expect(sinVector.rows[0]?.n).toBe(0);

    await db().query(
      "UPDATE tenders SET title = 'Compra de diésel para la planta' WHERE nog = 32366973",
    );
    await actualizarBusqueda(db(), ["32366973"]);
    const diesel = await db().query<{ title: string }>(`
      SELECT title
      FROM tenders
      WHERE nog = 32366973
        AND search @@ websearch_to_tsquery('spanish', unaccent('diésel'))
        AND search @@ websearch_to_tsquery('spanish', 'diesel')
    `);
    expect(diesel.rows).toHaveLength(1);
  });

  it("la búsqueda no encuentra el nombre ni la afiliación ocultos de un paciente", async () => {
    const buscar = async (palabras: string) =>
      (
        await db().query<{ n: number }>(
          `SELECT count(*)::int AS n FROM tenders
           WHERE nog = 32366973
             AND search @@ websearch_to_tsquery('spanish', unaccent($1))`,
          [palabras],
        )
      ).rows[0]?.n;
    await db().query(
      "UPDATE tenders SET title = 'Medicamento para paciente Juana Pérez Xol, afiliación No. 123456789, según receta' WHERE nog = 32366973",
    );
    await actualizarBusqueda(db(), ["32366973"]);
    expect(await buscar("Xol")).toBe(0);
    expect(await buscar("123456789")).toBe(0);
    expect(await buscar("medicamento receta")).toBe(1);

    // Ya cargado sin la regla: la pasada de cada carga lo corrige.
    await db().query(
      `UPDATE tenders SET search = to_tsvector('spanish', unaccent(title))
       WHERE nog = 32366973`,
    );
    expect(await buscar("Xol")).toBe(1);
    expect(await actualizarBusquedaConDatosPersonales(db())).toBeGreaterThan(0);
    expect(await buscar("Xol")).toBe(0);
  });

  it("de un NIT con dos nombres se queda el de fecha más reciente", async () => {
    await db().query(`
      INSERT INTO tenders (nog, ocid, source_month, buyer_nit, buyer_name, department, date_published)
      VALUES
        (9100000000001, 'ocds-test-viejo', '2026-11', 'NIT-TEST', 'Nombre viejo', 'ANTIGUO', TIMESTAMPTZ '2026-11-01T00:00:00Z'),
        (9100000000002, 'ocds-test-nuevo', '2026-11', 'NIT-TEST', 'Nombre nuevo', 'RECIENTE', TIMESTAMPTZ '2026-11-20T00:00:00Z')
    `);
    await podarYActualizarBuyers(db());
    const buyer = await db().query(
      "SELECT name, department FROM buyers WHERE nit = 'NIT-TEST'",
    );
    expect(buyer.rows).toEqual([
      { name: "Nombre nuevo", department: "RECIENTE" },
    ]);
  });

  it("conserva la retención y borra el mes más viejo con sus ítems", async () => {
    for (let mes = 1; mes <= MESES_CONSERVADOS; mes += 1) {
      const clave = `2014-${String(mes).padStart(2, "0")}`;
      const nog = 9100000000100 + mes;
      await db().query(
        `INSERT INTO tenders (nog, ocid, source_month, buyer_nit, buyer_name)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          nog,
          `ocds-test-${clave}`,
          clave,
          mes === 1 ? "NIT-VIEJO" : null,
          mes === 1 ? "Entidad vieja" : null,
        ],
      );
      await db().query(
        "INSERT INTO etl_runs (month, rows, status) VALUES ($1, 1, 'ok')",
        [clave],
      );
    }
    await db().query(
      "INSERT INTO items (nog, item_id, description) VALUES (9100000000101, 'viejo', 'se borra')",
    );

    const poda = await podarYActualizarBuyers(db());
    expect(poda.mesesBorrados).toEqual(["2014-01"]);

    const queda = await db().query<{ source_month: string }>(
      "SELECT DISTINCT source_month FROM tenders ORDER BY source_month",
    );
    const meses = queda.rows.map((fila) => fila.source_month);
    expect(meses).toHaveLength(MESES_CONSERVADOS);
    expect(meses[0]).toBe("2014-02");
    expect(meses).toContain("2026-11");
    expect(meses).not.toContain("2014-01");

    const itemViejo = await db().query(
      "SELECT 1 FROM items WHERE nog = 9100000000101",
    );
    expect(itemViejo.rowCount).toBe(0);
    const corridaVieja = await db().query(
      "SELECT 1 FROM etl_runs WHERE month = '2014-01'",
    );
    expect(corridaVieja.rowCount).toBe(0);
    const buyerViejo = await db().query(
      "SELECT 1 FROM buyers WHERE nit = 'NIT-VIEJO'",
    );
    expect(buyerViejo.rowCount).toBe(0);
    const reciente = await db().query(
      "SELECT name FROM buyers WHERE nit = 'NIT-TEST'",
    );
    expect(reciente.rows[0]?.name).toBe("Nombre nuevo");
  });

  describe("carga incremental en casos de borde", () => {
    interface Fixture {
      records: { compiledRelease: Record<string, unknown> }[];
    }

    const cargar = (desde: string): Promise<unknown> =>
      cargarOcds({
        raiz: desde,
        databaseUrl: url,
        desde: "2026-11",
        hasta: "2026-11",
        log: () => undefined,
      });

    /** Borra todo y carga `desde`: la huella de una carga desde cero. */
    async function desdeCero(desde: string): Promise<string> {
      await db().query(`
        TRUNCATE TABLE tenders, items, awards, bids, buyers, etl_runs
        RESTART IDENTITY CASCADE
      `);
      await cargar(desde);
      return huellaContenido(db());
    }

    function delNog(json: Fixture, nog: string) {
      const record = json.records.find(
        (r) =>
          (r.compiledRelease.tender as { id: string }).id === `GT-NOG-${nog}`,
      );
      if (record === undefined) {
        throw new Error(`El fixture no trae el NOG ${nog}`);
      }
      return record.compiledRelease as {
        bids?: { details: unknown[] };
        awards?: { value: { amount: number } }[];
      };
    }

    // Copias del fixture real con un solo NOG cambiado.
    it.each<[string, string, (json: Fixture, nog: string) => void]>([
      [
        "pierde todas sus ofertas",
        "29921414",
        (json, nog) => {
          delete delNog(json, nog).bids;
        },
      ],
      [
        "pierde su adjudicación",
        "29921422",
        (json, nog) => {
          delete delNog(json, nog).awards;
        },
      ],
      [
        "cambia solo en adjudicaciones",
        "31219187",
        (json, nog) => {
          const award = delNog(json, nog).awards?.[0];
          if (award === undefined) {
            throw new Error(`El NOG ${nog} no trae adjudicación`);
          }
          award.value.amount += 1;
        },
      ],
      [
        "desaparece del mes",
        "31089879",
        (json, nog) => {
          const record = delNog(json, nog);
          json.records = json.records.filter(
            (r) => r.compiledRelease !== record,
          );
        },
      ],
    ])(
      "un NOG que %s: solo ese se reescribe e iguala a una carga desde cero",
      async (_caso, nog, cambiar) => {
        // Desde cero: las pruebas anteriores dejan filas sueltas.
        await desdeCero(raiz);
        const antes = await versionesFilas(db());
        const json = JSON.parse(await readFile(fixture, "utf8")) as Fixture;
        cambiar(json, nog);
        const otra = await mkdtemp(join(tmpdir(), "radar-borde-"));
        try {
          const jsonPath = join(otra, "variante.json");
          await writeFile(jsonPath, JSON.stringify(json));
          await aplanarOcds({
            jsonPath,
            salidaDir: directorioOcds(otra, {
              anio: 2026,
              mes: 11,
              clave: "2026-11",
            }),
            sourceMonth: "2026-11",
          });
          await guardarManifest(rutaManifest(otra), {
            meses: {
              "2026-11": {
                sha256: "ef".repeat(32),
                records: json.records.length,
                procesado_en: "2026-11-24T00:00:00.000Z",
              },
            },
          });
          await cargar(otra);
          const despues = await versionesFilas(db());
          const cambiadas = [
            ...despues.filter((v) => !antes.includes(v)),
            ...antes.filter((v) => !despues.includes(v)),
          ];
          expect(new Set(cambiadas.map((v) => v.split(":")[1]))).toEqual(
            new Set([nog]),
          );
          const incremental = await huellaContenido(db());
          expect(await desdeCero(otra)).toBe(incremental);
        } finally {
          await rm(otra, { recursive: true, force: true });
        }
      },
      60_000,
    );
  });
});

it("arma la ruta del manifest y no lista carpetas temporales", async () => {
  const raiz = await mkdtemp(join(tmpdir(), "radar-manifest-"));
  try {
    const mes = { anio: 2026, mes: 11, clave: "2026-11" };
    await mkdir(directorioOcds(raiz, mes), { recursive: true });
    for (const tabla of ["tenders", "items", "awards", "bids", "releases"]) {
      await writeFile(
        join(directorioOcds(raiz, mes), `${tabla}.parquet`),
        "ok",
      );
    }
    await escribirParquetBasura(raiz);
    await guardarManifest(rutaManifest(raiz), {
      meses: {
        "2026-11": {
          sha256: "ab".repeat(32),
          records: 1,
          procesado_en: "2026-11-24T00:00:00.000Z",
        },
      },
    });

    const meses = await mesesParaCargar(raiz);
    expect(meses.map((entrada) => entrada.clave)).toEqual(["2026-11"]);
    await expect(mesesParaCargar(raiz, "2026-10", "2026-10")).rejects.toThrow(
      /no está en data\/manifest.json/,
    );
  } finally {
    await rm(raiz, { recursive: true, force: true });
  }
});

it("omite con aviso el mes en curso que el ETL no publicó y falla con uno vencido", async () => {
  const raiz = await mkdtemp(join(tmpdir(), "radar-omitido-"));
  try {
    for (const clave of ["2026-10", "2026-11"]) {
      const mes = { anio: 2026, mes: Number(clave.slice(5)), clave };
      await mkdir(directorioOcds(raiz, mes), { recursive: true });
      for (const tabla of ["tenders", "items", "awards", "bids", "releases"]) {
        await writeFile(
          join(directorioOcds(raiz, mes), `${tabla}.parquet`),
          "ok",
        );
      }
    }
    const entrada = {
      sha256: "ab".repeat(32),
      records: 1,
      procesado_en: "2026-12-02T07:06:00.000Z",
    };
    await guardarManifest(rutaManifest(raiz), {
      meses: { "2026-10": entrada, "2026-11": entrada },
    });

    // La corrida del 2 dic 2026: rango 2026-10..2026-12, diciembre sin publicar.
    const avisos: string[] = [];
    const meses = await mesesParaCargar(raiz, "2026-10", "2026-12", {
      hoy: new Date("2026-12-02T07:06:00Z"),
      log: (mensaje) => avisos.push(mensaje),
    });
    expect(meses.map((mes) => mes.clave)).toEqual(["2026-10", "2026-11"]);
    expect(avisos).toEqual([
      "Aviso: 2026-12 no está en data/manifest.json (aún no publicado), se omite",
    ]);

    // Ya en enero, diciembre vencido sin cargar es un error real.
    await expect(
      mesesParaCargar(raiz, "2026-11", "2027-01", {
        hoy: new Date("2027-01-02T07:06:00Z"),
        log: () => undefined,
      }),
    ).rejects.toThrow(/2026-12: no está en data\/manifest.json/);

    // Si no queda ningún mes para cargar, también falla.
    await expect(
      mesesParaCargar(raiz, "2026-12", "2026-12", {
        hoy: new Date("2026-12-02T07:06:00Z"),
        log: () => undefined,
      }),
    ).rejects.toThrow(/no tiene meses para cargar/);

    // Un mes en el manifest sin su Parquet sigue fallando aunque sea el actual.
    await rm(
      join(
        directorioOcds(raiz, { anio: 2026, mes: 11, clave: "2026-11" }),
        "bids.parquet",
      ),
    );
    await expect(
      mesesParaCargar(raiz, "2026-10", "2026-12", {
        hoy: new Date("2026-11-15T00:00:00Z"),
        log: () => undefined,
      }),
    ).rejects.toThrow(/2026-11: falta .*bids.parquet/);
  } finally {
    await rm(raiz, { recursive: true, force: true });
  }
});

async function escribirParquetBasura(raiz: string): Promise<void> {
  const anio = join(raiz, "data", "ocds", "anio=2026");
  for (const nombre of ["mes=11.tmp-x", "mes=11.old-x"]) {
    const dir = join(anio, nombre);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "tenders.parquet"), `basura ${nombre}`);
    await writeFile(join(dir, "items.parquet"), `basura ${nombre}`);
    await writeFile(join(dir, "awards.parquet"), `basura ${nombre}`);
  }
}

async function urlDePrueba(databaseUrl: string): Promise<string> {
  const admin = new URL(databaseUrl);
  admin.pathname = "/postgres";
  const client = crearCliente(admin.toString());
  await client.connect();
  try {
    const existe = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = 'radar_test'",
    );
    if ((existe.rowCount ?? 0) === 0) {
      await client.query("CREATE DATABASE radar_test");
    }
  } finally {
    await client.end();
  }
  const destino = new URL(databaseUrl);
  destino.pathname = "/radar_test";
  return destino.toString();
}

const TABLAS = [
  "tenders",
  "items",
  "awards",
  "bids",
  "buyers",
  "etl_runs",
] as const;

async function conteos(client: Client): Promise<Record<string, number>> {
  const salida: Record<string, number> = {};
  for (const tabla of TABLAS) {
    const resultado = await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM ${tabla}`,
    );
    const n = resultado.rows[0]?.n;
    if (n === undefined) {
      throw new Error(`No se pudo contar ${tabla}`);
    }
    salida[tabla] = n;
  }
  return salida;
}

/** «tabla:nog:versión» de cada fila; la versión cambia si la fila se reescribe. */
async function versionesFilas(client: Client): Promise<string[]> {
  const r = await client.query<{ v: string }>(`
    SELECT 'tenders:' || nog || ':' || xmin AS v FROM tenders
    UNION ALL SELECT 'items:' || nog || ':' || id || '/' || xmin FROM items
    UNION ALL SELECT 'awards:' || nog || ':' || id || '/' || xmin FROM awards
    UNION ALL SELECT 'bids:' || nog || ':' || id || '/' || xmin FROM bids
    ORDER BY 1
  `);
  return r.rows.map((fila) => fila.v);
}

/** md5 de tenders (con derivados y búsqueda) y de las hijas sin su id. */
async function huellaContenido(client: Client): Promise<string> {
  const r = await client.query<{ h: string }>(`
    SELECT md5(concat_ws('|',
      (SELECT string_agg((to_jsonb(t) - 'updated_at')::text, ',' ORDER BY nog) FROM tenders AS t),
      (SELECT string_agg(x::text, ',' ORDER BY x::text) FROM (SELECT nog, item_id, description, unspsc, quantity, unit_name FROM items) AS x),
      (SELECT string_agg(x::text, ',' ORDER BY x::text) FROM (SELECT nog, award_id, supplier_id, supplier_name, amount_gtq, award_date, status_detail FROM awards) AS x),
      (SELECT string_agg(x::text, ',' ORDER BY x::text) FROM (SELECT nog, bid_id, status, bid_date, amount_gtq, currency, tenderer_id, tenderer_name FROM bids) AS x)
    )) AS h
  `);
  return r.rows[0]?.h ?? "";
}
