import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import {
  MesNoPublicado,
  descargarSha,
  descargarZip,
  extraerJsonDelZip,
  sha256Archivo,
} from "../../packages/etl/src/descarga";
import { parsearMes, type Mes } from "../../packages/etl/src/meses";
import {
  MAX_LISTA,
  MAX_POR_CATEGORIA,
  MIN_LISTA,
  aCsv,
  aMarkdown,
  construirLista,
  cumpleFiltros,
  motivosExclusion,
  quetzales,
  type Adjudicacion,
  type Candidato,
  type Resumen,
} from "./seleccionar";

const MESES = ["2026-09", "2026-10", "2026-11"] as const;

const AQUI = dirname(fileURLToPath(import.meta.url));
const DESCARGAS = join(AQUI, "descargas");
const SALIDA = join(AQUI, "salida");

// pnpm no deja ver las dependencias del ETL desde scripts/. DuckDB ya está
// instalado para el ETL; se reutiliza esa copia, sin agregar otra.
const exigirDesdeEtl = createRequire(
  new URL("../../packages/etl/package.json", import.meta.url),
);

interface ConexionDuck {
  run(sql: string): Promise<void>;
  runAndReadAll(sql: string): Promise<{
    getRowObjectsJson(): Record<string, unknown>[];
  }>;
  closeSync(): void;
}

interface InstanciaDuck {
  connect(): Promise<ConexionDuck>;
  closeSync(): void;
}

const { DuckDBInstance } = exigirDesdeEtl("@duckdb/node-api") as {
  DuckDBInstance: {
    create(ruta?: string): Promise<InstanciaDuck>;
  };
};

interface ArchivoMes {
  ruta: string;
  sha: string;
}

interface ConteoMes {
  clave: string;
  sha: string;
  procesos: number;
  filas: number;
  sinRol: number;
  noActivas: number;
  fueraDePeriodo: number;
}

async function main(): Promise<void> {
  await mkdir(DESCARGAS, { recursive: true });
  const trabajo = join(tmpdir(), `candidatos-validacion-${process.pid}`);
  await mkdir(trabajo, { recursive: true });
  try {
    const leidos: ConteoMes[] = [];
    for (const clave of MESES) {
      const mes = parsearMes(clave);
      const archivo = await asegurarJson(mes);
      if (archivo === null) {
        console.log(
          `${clave}: sin archivo publicado (HTTP 204 o 404). Se omite.`,
        );
        continue;
      }
      console.log(`${clave}: extrayendo adjudicaciones`);
      const conteo = await extraer(archivo.ruta, clave, trabajo);
      leidos.push({ clave, sha: archivo.sha, ...conteo });
      console.log(
        `${clave}: ${conteo.procesos} procesos, ${conteo.filas} filas de proveedor`,
      );
    }
    if (leidos.length === 0) {
      throw new Error(
        "Ningún mes tiene archivo. Si la red bloquea ocds.guatecompras.gt, corre este script donde esa descarga sí responda.",
      );
    }

    const adjudicaciones = await leerAdjudicaciones(
      trabajo,
      leidos.map((mes) => mes.clave),
    );
    const { lista, resumen } = construirLista(adjudicaciones);
    imprimir(leidos, resumen);
    validarLista(lista, resumen);

    await mkdir(SALIDA, { recursive: true });
    const meses = leidos.map((mes) => mes.clave);
    await writeFile(join(SALIDA, "candidatos.csv"), aCsv(lista), "utf8");
    const markdown = join(SALIDA, "candidatos.md");
    await writeFile(markdown, aMarkdown(lista, resumen, meses), "utf8");
    // Prettier alinea las tablas. Sin este paso, pnpm lint falla en el markdown.
    await promisify(execFile)(
      "pnpm",
      ["exec", "prettier", "--write", markdown],
      { cwd: join(AQUI, "..", "..") },
    );
  } finally {
    await rm(trabajo, { recursive: true, force: true });
  }
}

async function asegurarJson(mes: Mes): Promise<ArchivoMes | null> {
  const jsonPath = join(DESCARGAS, `${mes.clave}.json`);
  let sha: string;
  try {
    sha = await descargarSha(mes);
  } catch (error) {
    if (error instanceof MesNoPublicado) {
      return null;
    }
    throw error;
  }
  if (existsSync(jsonPath) && (await sha256Archivo(jsonPath)) === sha) {
    console.log(`${mes.clave}: el JSON local coincide con el SHA publicado`);
    return { ruta: jsonPath, sha };
  }
  const zipPath = join(DESCARGAS, `${mes.clave}.zip`);
  console.log(`${mes.clave}: descargando ${mes.anio}/${mes.mes}`);
  try {
    await descargarZip(mes, zipPath);
  } catch (error) {
    if (error instanceof MesNoPublicado) {
      return null;
    }
    throw error;
  }
  await extraerJsonDelZip(zipPath, jsonPath);
  await rm(zipPath, { force: true });
  const real = await sha256Archivo(jsonPath);
  if (real !== sha) {
    throw new Error(
      `El SHA de ${mes.clave} no coincide con el publicado (${real} ≠ ${sha})`,
    );
  }
  return { ruta: jsonPath, sha };
}

async function extraer(
  jsonPath: string,
  clave: string,
  trabajo: string,
): Promise<Omit<ConteoMes, "clave" | "sha">> {
  const instance = await DuckDBInstance.create(":memory:");
  const connection = await instance.connect();
  try {
    await preparar(connection);
    await connection.run(`
      CREATE TEMP TABLE base AS
      SELECT json_extract(rec, '$.compiledRelease') AS cr
      FROM read_json(
        ${sqlLiteral(jsonPath)},
        columns = {records: 'JSON[]'},
        maximum_object_size = 2000000000
      ),
      UNNEST(records) AS t(rec)
    `);
    await connection.run(`
      COPY (
        SELECT DISTINCT
          json_extract_string(cr, '$.ocid') AS ocid,
          json_extract_string(cr, '$.buyer.name') AS buyer_name,
          json_extract_string(a, '$.id') AS award_id,
          json_extract_string(a, '$.status') AS status,
          TRY_CAST(json_extract_string(a, '$.date') AS TIMESTAMPTZ) AS award_date,
          TRY_CAST(json_extract(a, '$.value.amount') AS DECIMAL(18, 2)) AS amount,
          json_extract_string(a, '$.value.currency') AS currency,
          json_extract_string(sup, '$.id') AS supplier_id,
          json_extract_string(sup, '$.name') AS supplier_name,
          EXISTS (
            SELECT 1
            FROM UNNEST(COALESCE(TRY_CAST(json_extract(cr, '$.parties') AS JSON[]), CAST([] AS JSON[]))) AS u(p)
            WHERE json_extract_string(p, '$.id') = json_extract_string(sup, '$.id')
              AND json_contains(json_extract(p, '$.roles'), '"supplier"')
          ) AS en_parties
        FROM base
        CROSS JOIN UNNEST(COALESCE(TRY_CAST(json_extract(cr, '$.awards') AS JSON[]), CAST([] AS JSON[]))) AS t(a)
        CROSS JOIN UNNEST(COALESCE(TRY_CAST(json_extract(a, '$.suppliers') AS JSON[]), CAST([] AS JSON[]))) AS s(sup)
      ) TO ${sqlLiteral(join(trabajo, `${clave}-awards.parquet`))} (FORMAT PARQUET)
    `);
    await connection.run(`
      COPY (
        SELECT
          json_extract_string(cr, '$.ocid') AS ocid,
          json_extract_string(item, '$.classification.id') AS unspsc,
          left(json_extract_string(item, '$.description'), 160) AS descripcion
        FROM base
        CROSS JOIN UNNEST(COALESCE(TRY_CAST(json_extract(cr, '$.tender.items') AS JSON[]), CAST([] AS JSON[]))) AS t(item)
      ) TO ${sqlLiteral(join(trabajo, `${clave}-items.parquet`))} (FORMAT PARQUET)
    `);
    const procesos = await entero(
      connection,
      "SELECT count(*)::INTEGER FROM base",
    );
    const conteo = await fila(
      connection,
      `
        SELECT
          count(*)::INTEGER AS filas,
          count(*) FILTER (WHERE NOT en_parties)::INTEGER AS sin_rol,
          count(*) FILTER (WHERE status IS DISTINCT FROM 'active')::INTEGER AS no_activas,
          count(*) FILTER (
            WHERE award_date IS NULL
              OR award_date < TIMESTAMPTZ '2026-09-01'
              OR award_date >= TIMESTAMPTZ '2026-12-01'
          )::INTEGER AS fuera
        FROM read_parquet(${sqlLiteral(join(trabajo, `${clave}-awards.parquet`))})
      `,
    );
    return {
      procesos,
      filas: exigir(conteo, "filas"),
      sinRol: exigir(conteo, "sin_rol"),
      noActivas: exigir(conteo, "no_activas"),
      fueraDePeriodo: exigir(conteo, "fuera"),
    };
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
}

async function leerAdjudicaciones(
  trabajo: string,
  claves: readonly string[],
): Promise<Adjudicacion[]> {
  const instance = await DuckDBInstance.create(":memory:");
  const connection = await instance.connect();
  try {
    await preparar(connection);
    const awards = claves.map((clave) =>
      sqlLiteral(join(trabajo, `${clave}-awards.parquet`)),
    );
    const items = claves.map((clave) =>
      sqlLiteral(join(trabajo, `${clave}-items.parquet`)),
    );
    const lectorPremios = await connection.runAndReadAll(`
      SELECT
        supplier_id,
        supplier_name,
        ocid,
        award_id,
        amount,
        buyer_name,
        award_date
      FROM read_parquet([${awards.join(", ")}])
      WHERE status = 'active'
        AND en_parties
        AND award_date >= TIMESTAMPTZ '2026-09-01'
        AND award_date < TIMESTAMPTZ '2026-12-01'
        AND currency = 'GTQ'
        AND amount > 0
        AND supplier_name IS NOT NULL
        AND length(trim(supplier_name)) > 0
        AND buyer_name IS NOT NULL
        AND length(trim(buyer_name)) > 0
        AND supplier_id IS NOT NULL
        AND award_id IS NOT NULL
        AND ocid IS NOT NULL
    `);
    const lectorItems = await connection.runAndReadAll(`
      SELECT ocid, unspsc, descripcion
      FROM read_parquet([${items.join(", ")}])
    `);
    const porOcid = new Map<
      string,
      { unspsc: Set<string>; descripciones: Set<string> }
    >();
    for (const item of lectorItems.getRowObjectsJson()) {
      const ocid = texto(item.ocid);
      const grupo = porOcid.get(ocid) ?? {
        unspsc: new Set<string>(),
        descripciones: new Set<string>(),
      };
      const codigo = texto(item.unspsc).trim();
      const descripcion = texto(item.descripcion).trim();
      if (codigo.length > 0) {
        grupo.unspsc.add(codigo);
      }
      if (descripcion.length > 0) {
        grupo.descripciones.add(descripcion);
      }
      porOcid.set(ocid, grupo);
    }
    return lectorPremios.getRowObjectsJson().map((premio) => {
      const ocid = texto(premio.ocid);
      const grupo = porOcid.get(ocid);
      return {
        proveedorId: texto(premio.supplier_id),
        nombre: texto(premio.supplier_name).trim(),
        ocid,
        adjudicacionId: texto(premio.award_id),
        monto: monto(premio.amount),
        institucion: texto(premio.buyer_name).trim(),
        fechaIso: fecha(premio.award_date),
        unspsc: [...(grupo?.unspsc ?? [])].sort(),
        descripciones: [...(grupo?.descripciones ?? [])].sort(),
      };
    });
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
}

function validarLista(lista: readonly Candidato[], resumen: Resumen): void {
  if (!lista.every((fila) => cumpleFiltros(fila))) {
    throw new Error("Hay una fila de la lista que no cumple los filtros");
  }
  const porCategoria = new Map<string, number>();
  for (const fila of lista) {
    porCategoria.set(
      fila.categoria,
      (porCategoria.get(fila.categoria) ?? 0) + 1,
    );
  }
  for (const [categoria, n] of porCategoria) {
    if (n > MAX_POR_CATEGORIA) {
      throw new Error(`${categoria} tiene ${n} proveedores; el máximo es 6`);
    }
  }
  if (resumen.enLista < MIN_LISTA || resumen.enLista > MAX_LISTA) {
    throw new Error(
      `La lista tiene ${resumen.enLista} proveedores; se esperaban entre ${MIN_LISTA} y ${MAX_LISTA}`,
    );
  }
}

function imprimir(meses: readonly ConteoMes[], resumen: Resumen): void {
  console.log("");
  console.log("Meses leídos");
  for (const mes of meses) {
    console.log(
      `  ${mes.clave} sha ${mes.sha.slice(0, 12)} procesos ${mes.procesos} filas ${mes.filas} sin rol supplier ${mes.sinRol} no activas ${mes.noActivas} fuera de sep–nov ${mes.fueraDePeriodo}`,
    );
  }
  console.log("");
  console.log(`Proveedores distintos: ${resumen.proveedoresDistintos}`);
  let excluidos = 0;
  for (const motivo of motivosExclusion()) {
    const n = resumen.excluidos[motivo];
    excluidos += n;
    console.log(`  excluidos por ${motivo}: ${n}`);
  }
  console.log(`  excluidos por nombre, total: ${excluidos}`);
  console.log(
    `  fuera de ${3} a ${40} adjudicaciones: ${resumen.fueraDeRango}`,
  );
  console.log(`  mediana de Q90,000 o más: ${resumen.medianaAlta}`);
  console.log(`  total de Q600,000 o más: ${resumen.totalAlto}`);
  console.log(`  menos de 2 instituciones: ${resumen.pocasInstituciones}`);
  console.log(`  sin 2 OCID de ejemplo: ${resumen.sinEjemplos}`);
  console.log(`Pasan los filtros: ${resumen.pasan}`);
  console.log(
    `En la lista: ${resumen.enLista} (empresas ${resumen.empresas}, personas individuales ${resumen.personas})`,
  );
  console.log(
    `  adjudicaciones mínimo ${resumen.minAdjudicaciones} máximo ${resumen.maxAdjudicaciones}`,
  );
  console.log(
    `  mediana máxima ${resumen.maxMediana === null ? "sin datos" : quetzales(resumen.maxMediana)}`,
  );
  console.log(`  instituciones mínimo ${resumen.minInstituciones}`);
  console.log("Por categoría (máximo 6):");
  for (const categoria of resumen.porCategoria) {
    console.log(
      `  ${categoria.categoria}: ${categoria.n} (dudosas ${categoria.dudosas})`,
    );
  }
  console.log("");
  console.log(`CSV y markdown en ${SALIDA}`);
}

async function preparar(connection: ConexionDuck): Promise<void> {
  await connection.run("SET TimeZone = 'America/Guatemala'");
  await connection.run("SET memory_limit = '8GB'");
  await connection.run("SET threads = 1");
  await connection.run("SET preserve_insertion_order = false");
  await connection.run(`SET temp_directory = ${sqlLiteral(tmpdir())}`);
}

function sqlLiteral(valor: string): string {
  return `'${valor.replaceAll("'", "''")}'`;
}

async function entero(connection: ConexionDuck, sql: string): Promise<number> {
  const resultado = await fila(connection, sql);
  return exigir(resultado, Object.keys(resultado)[0] ?? "");
}

async function fila(
  connection: ConexionDuck,
  sql: string,
): Promise<Record<string, number>> {
  const lector = await connection.runAndReadAll(sql);
  const primera = lector.getRowObjectsJson()[0];
  if (primera === undefined) {
    throw new Error("La consulta no devolvió filas");
  }
  const salida: Record<string, number> = {};
  for (const [clave, valor] of Object.entries(primera)) {
    salida[clave] = comoEntero(valor);
  }
  return salida;
}

function exigir(mapa: Record<string, number>, clave: string): number {
  const valor = mapa[clave];
  if (valor === undefined) {
    throw new Error(`La consulta no devolvió ${clave}`);
  }
  return valor;
}

function comoEntero(valor: unknown): number {
  const numero = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isSafeInteger(numero)) {
    throw new Error(`Se esperaba un entero y llegó ${String(valor)}`);
  }
  return numero;
}

function texto(valor: unknown): string {
  if (valor === null || valor === undefined) {
    return "";
  }
  return String(valor);
}

function monto(valor: unknown): number {
  const numero = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(numero)) {
    throw new Error(`Monto ilegible: ${String(valor)}`);
  }
  return Math.round(numero * 100) / 100;
}

function fecha(valor: unknown): string {
  if (valor instanceof Date) {
    return valor.toISOString();
  }
  const instante = new Date(String(valor));
  if (Number.isNaN(instante.getTime())) {
    throw new Error(`Fecha ilegible: ${String(valor)}`);
  }
  return instante.toISOString();
}

await main();
