import { existsSync } from "node:fs";
import { ocultarDatosPersonales } from "@radar-guatecompras/core/datos-personales";
import { MODALIDADES_ABIERTAS } from "@radar-guatecompras/core/modalidades";
import { join } from "node:path";
import {
  DuckDBInstance,
  type DuckDBConnection,
  type Json,
} from "@duckdb/node-api";
import type { Client } from "pg";
import { leerManifest, mesesPublicados } from "./manifest.js";
import { esMesActualOPosterior, mesesDelRango, type Mes } from "./meses.js";
import {
  MESES_CONSERVADOS,
  podarAlertasPendientes,
  podarCorreos,
  podarYActualizarBuyers,
} from "./poda.js";
import {
  derivarProcesos,
  recalcularComprasCercanas,
  recalcularPlazos,
} from "./derivar.js";
import {
  archivosDeMigracion,
  directorioMigracionesPorDefecto,
} from "./migrar.js";
import { conectar, enTransaccion } from "./postgres.js";
import { directorioOcds, rutaManifest, rutaParquet } from "./rutas.js";

const TABLAS_CARGA = [
  "tenders",
  "items",
  "awards",
  "bids",
  "releases",
] as const;
type TablaCarga = (typeof TABLAS_CARGA)[number];

const LOTE = 2000;

export interface OpcionesCarga {
  raiz: string;
  databaseUrl: string;
  desde?: string;
  hasta?: string;
  conservarMeses?: number;
  /**
   * Rehace la búsqueda de todo proceso cargado que pueda traer datos de
   * pacientes. Solo hace falta una vez cada vez que cambia la regla de
   * datos-personales.ts: cada noche lee ~12 mil procesos y el plan gratis
   * tiene poco presupuesto de disco.
   */
  rehacerBusqueda?: boolean;
  log?: (mensaje: string) => void;
  /** Se inyecta para probar la revisión del cierre publicado. */
  ahora?: Date;
}

export interface ResultadoMes {
  mes: string;
  tenders: number;
  items: number;
  awards: number;
  bids: number;
  eventos: number;
}

export interface ResultadoCarga {
  meses: ResultadoMes[];
  mesesBorrados: string[];
  buyers: number;
  plazos: number;
  /** Filas de compras_cercanas (compras en algún grupo, por ventana). */
  comprasCercanas: number;
  cierrePublicado: { vigentes: number; sinFecha: number };
}

type Fila = Record<string, string | null>;

export async function cargarOcds(
  opciones: OpcionesCarga,
): Promise<ResultadoCarga> {
  if ((opciones.desde === undefined) !== (opciones.hasta === undefined)) {
    throw new Error("desde y hasta van juntos");
  }
  const log = opciones.log ?? ((mensaje: string) => console.log(mensaje));
  const meses = await mesesParaCargar(
    opciones.raiz,
    opciones.desde,
    opciones.hasta,
    { log },
  );
  const client = await conectar(opciones.databaseUrl);
  try {
    await exigirEsquema(client);
    const manifest = await leerManifest(rutaManifest(opciones.raiz));
    const instance = await DuckDBInstance.create();
    const connection = await instance.connect();
    const resultados: ResultadoMes[] = [];
    try {
      await connection.run("SET TimeZone = 'UTC'");
      for (const mes of meses) {
        const inicio = new Date();
        const resultado = await enTransaccion(client, () =>
          cargarMes(
            client,
            connection,
            opciones.raiz,
            mes,
            manifest.meses[mes.clave]?.sha256 ?? null,
            inicio,
            log,
          ),
        );
        resultados.push(resultado);
        log(
          `${resultado.mes} cargado: tenders=${resultado.tenders} items=${resultado.items} awards=${resultado.awards} bids=${resultado.bids} eventos=${resultado.eventos}`,
        );
      }
    } finally {
      connection.closeSync();
      instance.closeSync();
    }

    const poda = await podarYActualizarBuyers(
      client,
      opciones.conservarMeses ?? MESES_CONSERVADOS,
    );
    const detalle =
      poda.mesesBorrados.length === 0
        ? "ninguno"
        : poda.mesesBorrados.join(", ");
    log(`Poda: meses borrados ${detalle}. Buyers: ${poda.buyers}`);
    if (opciones.rehacerBusqueda === true) {
      const sensibles = await enTransaccion(client, () =>
        actualizarBusquedaConDatosPersonales(client),
      );
      log(`Búsqueda sin datos de pacientes: ${sensibles} NOG revisados`);
    }
    const plazos = await enTransaccion(client, () => recalcularPlazos(client));
    log(`Plazos habituales: ${plazos} grupos`);
    const comprasCercanas = await enTransaccion(client, () =>
      recalcularComprasCercanas(client),
    );
    log(`Compras cercanas: ${comprasCercanas} filas`);
    log(`Registro de correos: ${await podarCorreos(client)} filas borradas`);
    log(
      `Alertas sin confirmar: ${await podarAlertasPendientes(client)} borradas`,
    );
    const cierrePublicado = await revisarCierrePublicado(
      client,
      opciones.ahora ?? new Date(),
      log,
    );
    // La carga solo reescribe los procesos que cambiaron, pero esos y los
    // borrados dejan filas muertas. Sin vacuum, los conteos por índice (la
    // proporción del comprador en la ficha) vuelven a leer la tabla hasta que
    // pase el autovacuum. Va fuera de transacción. Nunca VACUUM FULL aquí.
    await client.query(
      "VACUUM (ANALYZE) tenders, items, awards, bids, compras_cercanas",
    );
    log("Vacuum: tenders, items, awards, bids, compras_cercanas");
    return {
      meses: resultados,
      mesesBorrados: poda.mesesBorrados,
      buyers: poda.buyers,
      plazos,
      comprasCercanas,
      cierrePublicado,
    };
  } finally {
    await client.end();
  }
}

const DIAS_CIERRE_PUBLICADO = 15;
/** Desde aquí se avisa: la fuente dejó de publicar el cierre (dic 2026: 0 %). */
const MAX_SIN_CIERRE_PUBLICADO = 0.2;

/**
 * Cuántas vigentes recientes de modalidad abierta vienen sin tender_end, el
 * cierre publicado (core/cierre.ts). La fuente ya cambió ese campo una vez: si
 * vuelve a cambiar, avisa sin detener la carga.
 */
async function revisarCierrePublicado(
  client: Client,
  ahora: Date,
  log: (mensaje: string) => void,
): Promise<ResultadoCarga["cierrePublicado"]> {
  const { rows } = await client.query<{ vigentes: number; sinFecha: number }>(
    `
      SELECT count(*)::int AS vigentes,
        count(*) FILTER (WHERE tender_end IS NULL)::int AS "sinFecha"
      FROM tenders
      WHERE status_detail = 'Vigente'
        AND method_detail ILIKE ANY ($1::text[])
        AND date_published <= $2::timestamptz
        AND date_published
          >= $2::timestamptz - interval '${DIAS_CIERRE_PUBLICADO} days'
    `,
    [[...MODALIDADES_ABIERTAS], ahora.toISOString()],
  );
  const { vigentes, sinFecha } = rows[0]!;
  const parte = vigentes === 0 ? 0 : sinFecha / vigentes;
  const resumen = `Cierre publicado: ${sinFecha} de ${vigentes} vigentes de los últimos ${DIAS_CIERRE_PUBLICADO} días vienen sin fecha (${Math.round(parte * 100)} %)`;
  if (parte > MAX_SIN_CIERRE_PUBLICADO) {
    // En Actions, «::warning::» lo sube al resumen de la corrida.
    const aviso = process.env.GITHUB_ACTIONS === "true" ? "::warning::" : "";
    log(
      `${aviso}Aviso: ${resumen}. Revisa si Guatecompras cambió tenderPeriod.endDate.`,
    );
  } else {
    log(resumen);
  }
  return { vigentes, sinFecha };
}

/**
 * Texto que puede traer datos de pacientes: superconjunto en SQL de la guarda
 * de ocultarDatosPersonales (MARCAS_DATO_PERSONAL en core/datos-personales).
 */
const POSIBLE_DATO_PERSONAL =
  "(paciente|afiliad|afiliac|beneficiari|a nombre de|\\m(dpi|cui)\\M)";

/** Título y descripciones de los ítems de cada NOG, para `tenders.search`. */
const TEXTO_BUSQUEDA = `
  SELECT tt.nog,
         coalesce(tt.title, '') || ' ' || coalesce(
           string_agg(i.description, ' ' ORDER BY i.item_id), ''
         ) AS texto
  FROM jsonb_array_elements_text($1::jsonb) AS n(nog)
  JOIN tenders AS tt ON tt.nog = n.nog::bigint
  LEFT JOIN items AS i
    ON i.nog = tt.nog
   AND i.description IS NOT NULL
  GROUP BY tt.nog, tt.title
`;

/**
 * Llena `tenders.search` con el título y las descripciones de los ítems ya
 * insertados. `unaccent` va dentro del vector; la consulta recomendada también
 * lo aplica. No toca `embedding` (queda NULL hasta la fase 5). El texto con
 * datos de pacientes pasa antes por ocultarDatosPersonales (la misma regla de
 * web, CSV y MCP): buscar un nombre oculto no devuelve la compra.
 */
export async function actualizarBusqueda(
  client: Client,
  nogs: readonly string[],
): Promise<void> {
  if (nogs.length === 0) {
    return;
  }
  // Solo escribe si el vector cambia: una fila reescrita es espacio muerto.
  await client.query(
    `
      UPDATE tenders AS t
      SET search = s.search
      FROM (
        SELECT x.nog, to_tsvector('spanish', unaccent(x.texto)) AS search
        FROM (${TEXTO_BUSQUEDA}) AS x
        WHERE x.texto !~* '${POSIBLE_DATO_PERSONAL}'
      ) AS s
      WHERE t.nog = s.nog
        AND t.search IS DISTINCT FROM s.search
    `,
    [JSON.stringify(nogs)],
  );
  const { rows } = await client.query<{ nog: string; texto: string }>(
    `
      SELECT x.nog::text AS nog, x.texto
      FROM (${TEXTO_BUSQUEDA}) AS x
      WHERE x.texto ~* '${POSIBLE_DATO_PERSONAL}'
    `,
    [JSON.stringify(nogs)],
  );
  if (rows.length === 0) {
    return;
  }
  await client.query(
    `
      UPDATE tenders AS t
      SET search = s.search
      FROM (
        SELECT x.nog, to_tsvector('spanish', unaccent(x.texto)) AS search
        FROM jsonb_to_recordset($1::jsonb) AS x(nog bigint, texto text)
      ) AS s
      WHERE t.nog = s.nog
        AND t.search IS DISTINCT FROM s.search
    `,
    [
      JSON.stringify(
        rows.map((fila) => ({
          nog: fila.nog,
          texto: ocultarDatosPersonales(fila.texto),
        })),
      ),
    ],
  );
}

/**
 * Rehace la búsqueda de todo proceso cargado que pueda traer datos de
 * pacientes (en producción, ~12 mil de ~143 mil, 12 dic 2026). Los procesos
 * que no cambian no pasan por actualizarBusqueda: así una regla nueva llega a
 * los ya cargados. Va solo con `rehacerBusqueda` (RADAR_REHACER_BUSQUEDA=1).
 * Solo escribe si el vector cambia. Devuelve cuántos NOG revisó.
 */
export async function actualizarBusquedaConDatosPersonales(
  client: Client,
): Promise<number> {
  // Por el índice GIN: el vector ya trae título e ítems, y tras ocultar
  // siguen las marcas («paciente», «afiliación», «DPI»…): solo cambia el dato.
  const { rows } = await client.query<{ nog: string }>(`
    SELECT t.nog::text AS nog
    FROM tenders AS t
    WHERE t.search @@ to_tsquery(
      'simple',
      'pacient:* | afili:* | beneficiari:* | dpi | cui | a <-> nombre <-> de'
    )
  `);
  await actualizarBusqueda(
    client,
    rows.map((fila) => fila.nog),
  );
  return rows.length;
}

/**
 * Los meses salen de `data/manifest.json`. La ruta es
 * `data/ocds/anio=YYYY/mes=MM/<tabla>.parquet`. No se listan directorios:
 * un ETL interrumpido puede dejar `mes=MM.tmp-*` y `mes=MM.old-*`.
 *
 * Con rango, el mes en curso (o uno posterior) que no está en el manifest se
 * omite con aviso: es el mismo que el ETL omite porque Guatecompras aún no lo
 * publica. Un mes vencido que falta sigue siendo un error.
 */
export async function mesesParaCargar(
  raiz: string,
  desde?: string,
  hasta?: string,
  opciones: { hoy?: Date; log?: (mensaje: string) => void } = {},
): Promise<Mes[]> {
  const log = opciones.log ?? ((mensaje: string) => console.log(mensaje));
  const hoy = opciones.hoy ?? new Date();
  if ((desde === undefined) !== (hasta === undefined)) {
    throw new Error("desde y hasta van juntos");
  }
  const ruta = rutaManifest(raiz);
  if (!existsSync(ruta)) {
    throw new Error("No existe data/manifest.json. Corre pnpm etl primero.");
  }
  const manifest = await leerManifest(ruta);
  const publicados = mesesPublicados(manifest);
  const presentes = new Set(publicados.map((mes) => mes.clave));
  const pedidos =
    desde !== undefined && hasta !== undefined
      ? mesesDelRango(desde, hasta)
      : publicados;
  const meses = pedidos.filter((mes) => {
    if (presentes.has(mes.clave) || !esMesActualOPosterior(mes, hoy)) {
      return true;
    }
    log(
      `Aviso: ${mes.clave} no está en data/manifest.json (aún no publicado), se omite`,
    );
    return false;
  });
  if (meses.length === 0) {
    throw new Error(
      "data/manifest.json no tiene meses para cargar. Corre pnpm etl primero.",
    );
  }
  for (const mes of meses) {
    if (!presentes.has(mes.clave)) {
      throw new Error(
        `${mes.clave}: no está en data/manifest.json. Corre pnpm etl --desde ${mes.clave} --hasta ${mes.clave}.`,
      );
    }
    for (const tabla of TABLAS_CARGA) {
      const archivo = rutaParquet(raiz, mes, tabla);
      if (!existsSync(archivo)) {
        throw new Error(`${mes.clave}: falta ${archivo}`);
      }
    }
  }
  return meses;
}

async function exigirEsquema(client: Client): Promise<void> {
  const esquema = await client.query<{
    tenders: string | null;
    unaccent: string | null;
  }>(`
    SELECT
      to_regclass('public.tenders')::text AS tenders,
      (SELECT extname FROM pg_extension WHERE extname = 'unaccent') AS unaccent
  `);
  const fila = esquema.rows[0];
  if (fila === undefined || fila.tenders === null) {
    throw new Error("Falta el esquema. Corre pnpm migrate.");
  }
  if (fila.unaccent === null) {
    throw new Error("Falta la extensión unaccent. Corre pnpm migrate.");
  }
  // El código de la carga da por hechas todas las migraciones del repo (por
  // ejemplo, columnas nuevas). Mejor este aviso que un error de columna.
  const hechas = await client.query<{ version: string }>(
    "SELECT version FROM schema_migrations",
  );
  const aplicadas = new Set(hechas.rows.map((f) => f.version));
  const pendientes = (
    await archivosDeMigracion(directorioMigracionesPorDefecto())
  ).filter((archivo) => !aplicadas.has(archivo));
  if (pendientes.length > 0) {
    throw new Error(
      `Faltan migraciones: ${pendientes.join(", ")}. Corre pnpm migrate.`,
    );
  }
}

async function cargarMes(
  client: Client,
  connection: DuckDBConnection,
  raiz: string,
  mes: Mes,
  sha: string | null,
  inicio: Date,
  log: (mensaje: string) => void,
): Promise<ResultadoMes> {
  // Se registra al terminar cada paso: si la carga se atora, el último renglón
  // dice cuál fue el último que sí terminó.
  let marca = performance.now();
  const paso = (nombre: string): void => {
    const ahora = performance.now();
    log(`${mes.clave} ${nombre}: ${((ahora - marca) / 1000).toFixed(1)} s`);
    marca = ahora;
  };
  const dir = directorioOcds(raiz, mes);
  const tenders = await leerTabla(
    connection,
    "tenders",
    join(dir, "tenders.parquet"),
  );
  const items = await leerTabla(
    connection,
    "items",
    join(dir, "items.parquet"),
  );
  const awards = await leerTabla(
    connection,
    "awards",
    join(dir, "awards.parquet"),
  );
  const bids = await leerTabla(connection, "bids", join(dir, "bids.parquet"));
  const eventos = await leerTabla(
    connection,
    "releases",
    join(dir, "releases.parquet"),
  );
  await exigirNogsUnicos(connection, join(dir, "tenders.parquet"), mes.clave);

  const mesesDistintos = new Set(
    tenders.map((fila) => fila.source_month).filter(esTexto),
  );
  if (
    tenders.length > 0 &&
    (mesesDistintos.size !== 1 || !mesesDistintos.has(mes.clave))
  ) {
    throw new Error(
      `${mes.clave}: source_month del Parquet no coincide con la carpeta`,
    );
  }
  if (tenders.some((fila) => !esTexto(fila.nog) || !esTexto(fila.ocid))) {
    throw new Error(`${mes.clave}: hay tenders sin nog u ocid`);
  }
  const nogSet = new Set(tenders.map((fila) => fila.nog).filter(esTexto));
  exigirNogsConocidos(mes.clave, "items", items, nogSet);
  exigirNogsConocidos(mes.clave, "awards", awards, nogSet);
  exigirNogsConocidos(mes.clave, "bids", bids, nogSet);
  exigirNogsConocidos(mes.clave, "releases", eventos, nogSet);

  const lista = [...nogSet];
  paso("leer");
  await insertarLotes(client, SQL_UPSERT_TENDERS, tenders);
  // Las hijas llegan a tablas temporales y solo se reescriben en la tabla
  // real para los NOG cuyo contenido cambió (ver reemplazarHijasCambiadas).
  await client.query(
    "CREATE TEMP TABLE carga_nogs (nog bigint PRIMARY KEY) ON COMMIT DROP",
  );
  await client.query(
    "INSERT INTO carga_nogs SELECT value::bigint FROM jsonb_array_elements_text($1::jsonb)",
    [JSON.stringify(lista)],
  );
  for (const tabla of TABLAS_HIJAS) {
    await client.query(
      `CREATE TEMP TABLE carga_${tabla} ON COMMIT DROP AS SELECT ${COLUMNAS_HIJAS[tabla]} FROM ${tabla} WITH NO DATA`,
    );
  }
  await insertarLotes(client, SQL_INSERT_ITEMS, items);
  await insertarLotes(client, SQL_INSERT_AWARDS, awards);
  await insertarLotes(client, SQL_INSERT_BIDS, bids);
  const cambiados = await reemplazarHijasCambiadas(client);
  await client.query(SQL_TEMP_EVENTOS);
  await insertarLotes(client, SQL_INSERT_EVENTOS, eventos);
  paso(`insertar (${cambiados} NOG con hijas nuevas o cambiadas)`);
  // Las filas recién insertadas no tienen estadísticas: autovacuum no las ve
  // hasta el COMMIT y nunca analiza las temporales.
  await client.query("ANALYZE tenders, items, awards, bids, tender_events");
  paso("analizar");
  await actualizarBusqueda(client, lista);
  paso("búsqueda");
  await derivarProcesos(client, lista);
  paso("derivar");
  await client.query(
    `
      DELETE FROM tenders
      WHERE source_month = $1
        AND nog NOT IN (
          SELECT value::bigint FROM jsonb_array_elements_text($2::jsonb)
        )
    `,
    [mes.clave, JSON.stringify(lista)],
  );
  paso("borrar ausentes");
  await client.query("DELETE FROM etl_runs WHERE month = $1", [mes.clave]);
  await client.query(
    `
      INSERT INTO etl_runs (month, sha, rows, status, started_at, finished_at)
      VALUES ($1, $2, $3, 'ok', $4, now())
    `,
    [mes.clave, sha, tenders.length, inicio],
  );
  return {
    mes: mes.clave,
    tenders: tenders.length,
    items: items.length,
    awards: awards.length,
    bids: bids.length,
    eventos: eventos.length,
  };
}

async function exigirNogsUnicos(
  connection: DuckDBConnection,
  ruta: string,
  mes: string,
): Promise<void> {
  const reader = await connection.runAndReadAll(`
    SELECT nog::VARCHAR AS nog
    FROM read_parquet(${sqlLiteral(ruta)})
    WHERE nog IS NOT NULL
    GROUP BY nog
    HAVING count(*) > 1
    LIMIT 5
  `);
  const duplicados = reader.getRowObjectsJson().map((fila) => String(fila.nog));
  if (duplicados.length > 0) {
    throw new Error(
      `${mes}: NOG duplicados en tenders: ${duplicados.join(", ")}`,
    );
  }
}

function esTexto(valor: string | null | undefined): valor is string {
  return typeof valor === "string";
}

function exigirNogsConocidos(
  mes: string,
  tabla: string,
  filas: Fila[],
  validos: Set<string>,
): void {
  for (const fila of filas) {
    if (!esTexto(fila.nog) || !validos.has(fila.nog)) {
      throw new Error(
        `${mes}: ${tabla} tiene un NOG que no está en tenders (${fila.nog ?? "null"})`,
      );
    }
  }
}

const TABLAS_HIJAS = ["items", "awards", "bids"] as const;

const COLUMNAS_HIJAS: Record<(typeof TABLAS_HIJAS)[number], string> = {
  items: "nog, item_id, description, unspsc, quantity, unit_name",
  awards:
    "nog, award_id, supplier_id, supplier_name, amount_gtq, award_date, status_detail",
  bids: "nog, bid_id, status, bid_date, amount_gtq, currency, tenderer_id, tenderer_name",
};

/**
 * «Cambió» = el contenido de sus ítems, adjudicaciones u ofertas no es igual
 * al que ya está en la base: se compara un md5 por NOG y tabla, de las filas
 * ya con sus tipos de Postgres y ordenadas. Se compara el contenido y no la
 * última versión del record OCDS porque así también se reescribe lo que
 * cambia por el aplanado (código del ETL) y se limpia lo que sobra en la
 * base. Solo esos NOG se borran y reinsertan; el resto no se toca.
 * Devuelve cuántos NOG se reescribieron.
 */
async function reemplazarHijasCambiadas(client: Client): Promise<number> {
  await client.query(
    "ANALYZE carga_nogs, carga_items, carga_awards, carga_bids",
  );
  const huella = (origen: string, columnas: string): string => `
    SELECT x.nog, md5(string_agg(x::text, '|' ORDER BY x::text)) AS h
    FROM (SELECT ${columnas} FROM ${origen}) AS x
    GROUP BY x.nog`;
  const diferencias = TABLAS_HIJAS.map(
    (tabla) => `
      SELECT coalesce(n.nog, v.nog) AS nog
      FROM (${huella(`carga_${tabla}`, COLUMNAS_HIJAS[tabla])}) AS n
      FULL JOIN (${huella(
        `${tabla} WHERE nog IN (SELECT nog FROM carga_nogs)`,
        COLUMNAS_HIJAS[tabla],
      )}) AS v ON v.nog = n.nog
      WHERE n.h IS DISTINCT FROM v.h`,
  ).join(" UNION ");
  await client.query(
    `CREATE TEMP TABLE carga_cambiados ON COMMIT DROP AS ${diferencias}`,
  );
  for (const tabla of TABLAS_HIJAS) {
    const columnas = COLUMNAS_HIJAS[tabla];
    await client.query(
      `DELETE FROM ${tabla} WHERE nog IN (SELECT nog FROM carga_cambiados)`,
    );
    await client.query(`
      INSERT INTO ${tabla} (${columnas})
      SELECT ${columnas} FROM carga_${tabla}
      WHERE nog IN (SELECT nog FROM carga_cambiados)
    `);
  }
  const n = await client.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM carga_cambiados",
  );
  return n.rows[0]?.n ?? 0;
}

async function insertarLotes(
  client: Client,
  sql: string,
  filas: Fila[],
): Promise<void> {
  for (let i = 0; i < filas.length; i += LOTE) {
    const lote = filas.slice(i, i + LOTE);
    if (lote.length === 0) {
      continue;
    }
    await client.query(sql, [JSON.stringify(lote)]);
  }
}

async function leerTabla(
  connection: DuckDBConnection,
  tabla: TablaCarga,
  ruta: string,
): Promise<Fila[]> {
  const reader = await connection.runAndReadAll(consulta(tabla, ruta));
  return reader.getRowObjectsJson().map((fila) => {
    const salida: Fila = {};
    for (const [clave, valor] of Object.entries(fila)) {
      salida[clave] = valorTexto(clave, valor);
    }
    return salida;
  });
}

function valorTexto(clave: string, valor: Json): string | null {
  if (valor === null) {
    return null;
  }
  if (typeof valor === "string") {
    return valor;
  }
  if (typeof valor === "number" || typeof valor === "boolean") {
    return String(valor);
  }
  throw new Error(`${clave}: valor no esperado en el Parquet`);
}

function consulta(tabla: TablaCarga, ruta: string): string {
  const archivo = sqlLiteral(ruta);
  switch (tabla) {
    case "tenders":
      return `
        SELECT
          nog::VARCHAR AS nog,
          ocid,
          tipo_numero,
          title,
          status_detail,
          method_detail,
          category,
          ${marcaTiempo("date_published")} AS date_published,
          ${marcaTiempo("tender_end")} AS tender_end,
          buyer_nit,
          buyer_name,
          unit_gcuc,
          unit_name,
          department,
          n_tenderers::VARCHAR AS n_tenderers,
          source_month
        FROM read_parquet(${archivo})
        ORDER BY nog
      `;
    case "items":
      return `
        SELECT
          nog::VARCHAR AS nog,
          item_id,
          description,
          unspsc,
          quantity::VARCHAR AS quantity,
          unit_name
        FROM read_parquet(${archivo})
        ORDER BY nog, item_id
      `;
    case "awards":
      return `
        SELECT
          nog::VARCHAR AS nog,
          award_id,
          supplier_id,
          supplier_name,
          amount::VARCHAR AS amount_gtq,
          ${marcaTiempo("award_date")} AS award_date,
          status_detail
        FROM read_parquet(${archivo})
        ORDER BY nog, award_id, supplier_id
      `;
    case "bids":
      return `
        SELECT
          nog::VARCHAR AS nog,
          bid_id,
          status,
          ${marcaTiempo("bid_date")} AS bid_date,
          amount::VARCHAR AS amount_gtq,
          currency,
          tenderer_id,
          tenderer_name
        FROM read_parquet(${archivo})
        ORDER BY nog, bid_id, tenderer_id
      `;
    case "releases":
      return `
        SELECT
          nog::VARCHAR AS nog,
          orden::VARCHAR AS orden,
          release_id,
          ${marcaTiempo("release_date")} AS release_date,
          tags
        FROM read_parquet(${archivo})
        WHERE release_id IS NOT NULL AND release_id <> ''
        ORDER BY nog, orden
      `;
    default: {
      const agotado: never = tabla;
      throw new Error(`Tabla no contemplada: ${String(agotado)}`);
    }
  }
}

function marcaTiempo(columna: string): string {
  return `CASE WHEN ${columna} IS NULL THEN NULL ELSE strftime(${columna}, '%Y-%m-%d %H:%M:%S%z') END`;
}

function sqlLiteral(valor: string): string {
  return `'${valor.replaceAll("'", "''")}'`;
}

const SQL_UPSERT_TENDERS = `
  INSERT INTO tenders (
    nog, ocid, tipo_numero, title, status_detail, method_detail, category,
    date_published, tender_end, buyer_nit, buyer_name,
    unit_gcuc, unit_name, department, n_tenderers, source_month, updated_at
  )
  SELECT
    nog::bigint,
    ocid,
    tipo_numero,
    title,
    status_detail,
    method_detail,
    category,
    NULLIF(date_published, '')::timestamptz,
    NULLIF(tender_end, '')::timestamptz,
    buyer_nit,
    buyer_name,
    unit_gcuc,
    unit_name,
    department,
    NULLIF(n_tenderers, '')::integer,
    source_month,
    now()
  FROM jsonb_to_recordset($1::jsonb) AS x(
    nog text,
    ocid text,
    tipo_numero text,
    title text,
    status_detail text,
    method_detail text,
    category text,
    date_published text,
    tender_end text,
    buyer_nit text,
    buyer_name text,
    unit_gcuc text,
    unit_name text,
    department text,
    n_tenderers text,
    source_month text
  )
  ON CONFLICT (nog) DO UPDATE SET
    ocid = EXCLUDED.ocid,
    tipo_numero = EXCLUDED.tipo_numero,
    title = EXCLUDED.title,
    status_detail = EXCLUDED.status_detail,
    method_detail = EXCLUDED.method_detail,
    category = EXCLUDED.category,
    date_published = EXCLUDED.date_published,
    tender_end = EXCLUDED.tender_end,
    buyer_nit = EXCLUDED.buyer_nit,
    buyer_name = EXCLUDED.buyer_name,
    unit_gcuc = EXCLUDED.unit_gcuc,
    unit_name = EXCLUDED.unit_name,
    department = EXCLUDED.department,
    n_tenderers = EXCLUDED.n_tenderers,
    source_month = EXCLUDED.source_month,
    updated_at = now()
  -- Sin cambios no se escribe: cada UPDATE deja una fila muerta.
  WHERE (
    tenders.ocid, tenders.tipo_numero, tenders.title, tenders.status_detail,
    tenders.method_detail, tenders.category, tenders.date_published,
    tenders.tender_end, tenders.buyer_nit, tenders.buyer_name,
    tenders.unit_gcuc, tenders.unit_name, tenders.department,
    tenders.n_tenderers, tenders.source_month
  ) IS DISTINCT FROM (
    EXCLUDED.ocid, EXCLUDED.tipo_numero, EXCLUDED.title, EXCLUDED.status_detail,
    EXCLUDED.method_detail, EXCLUDED.category, EXCLUDED.date_published,
    EXCLUDED.tender_end, EXCLUDED.buyer_nit, EXCLUDED.buyer_name,
    EXCLUDED.unit_gcuc, EXCLUDED.unit_name, EXCLUDED.department,
    EXCLUDED.n_tenderers, EXCLUDED.source_month
  )
`;

const SQL_INSERT_ITEMS = `
  INSERT INTO carga_items (nog, item_id, description, unspsc, quantity, unit_name)
  SELECT
    nog::bigint,
    item_id,
    description,
    unspsc,
    NULLIF(quantity, '')::numeric(18, 4),
    unit_name
  FROM jsonb_to_recordset($1::jsonb) AS x(
    nog text,
    item_id text,
    description text,
    unspsc text,
    quantity text,
    unit_name text
  )
`;

const SQL_INSERT_AWARDS = `
  INSERT INTO carga_awards (
    nog, award_id, supplier_id, supplier_name, amount_gtq, award_date, status_detail
  )
  SELECT
    nog::bigint,
    award_id,
    supplier_id,
    supplier_name,
    NULLIF(amount_gtq, '')::numeric(14, 2),
    NULLIF(award_date, '')::timestamptz,
    status_detail
  FROM jsonb_to_recordset($1::jsonb) AS x(
    nog text,
    award_id text,
    supplier_id text,
    supplier_name text,
    amount_gtq text,
    award_date text,
    status_detail text
  )
`;

// Monto en quetzales: si la oferta viene en otra moneda, amount_gtq queda NULL
// y la moneda se guarda para que nadie la sume como quetzales.
const SQL_INSERT_BIDS = `
  INSERT INTO carga_bids (
    nog, bid_id, status, bid_date, amount_gtq, currency, tenderer_id, tenderer_name
  )
  SELECT
    nog::bigint,
    bid_id,
    status,
    NULLIF(bid_date, '')::timestamptz,
    CASE WHEN coalesce(currency, 'GTQ') = 'GTQ'
      THEN NULLIF(amount_gtq, '')::numeric(14, 2)
    END,
    currency,
    tenderer_id,
    tenderer_name
  FROM jsonb_to_recordset($1::jsonb) AS x(
    nog text,
    bid_id text,
    status text,
    bid_date text,
    amount_gtq text,
    currency text,
    tenderer_id text,
    tenderer_name text
  )
`;

// Versiones del mes, solo mientras dura la transacción de la carga.
const SQL_TEMP_EVENTOS = `
  CREATE TEMP TABLE tender_events (
    nog bigint NOT NULL,
    orden integer NOT NULL,
    release_id text NOT NULL,
    release_date timestamptz,
    tags text[] NOT NULL DEFAULT '{}',
    PRIMARY KEY (nog, orden)
  ) ON COMMIT DROP
`;

const SQL_INSERT_EVENTOS = `
  INSERT INTO tender_events (nog, orden, release_id, release_date, tags)
  SELECT
    nog::bigint,
    orden::integer,
    release_id,
    NULLIF(release_date, '')::timestamptz,
    coalesce(string_to_array(NULLIF(tags, ''), ','), '{}')
  FROM jsonb_to_recordset($1::jsonb) AS x(
    nog text,
    orden text,
    release_id text,
    release_date text,
    tags text
  )
`;
