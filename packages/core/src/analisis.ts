import type { Pool } from "pg";
import { z } from "zod";
import { MINIMO_PARA_MEDIANA } from "./estimacion";
import { limpiarTitulo } from "./titulo";

/**
 * Explorar en Análisis, sobre los NOG cargados. Cifras, histograma, tabla y
 * pestañas usan los procesos adjudicados (con una adjudicación no cancelada)
 * con días en evaluación, es decir, con cierre de ofertas deducido: así la
 * tabla tiene cada fila con que se calculan las cifras. Todas las consultas
 * leen tenders_analisis_idx (0008).
 */

export const PESTANAS = [
  "procesos",
  "unidad",
  "proveedor",
  "producto",
] as const;
export type Pestana = (typeof PESTANAS)[number];

/** Tramos de una semana del histograma; el último queda abierto. */
export const TRAMOS = Array.from({ length: 10 }, (_, i) => {
  const desde = i === 0 ? 0 : i * 7 + 1;
  const hasta = i === 9 ? null : (i + 1) * 7;
  return {
    clave: hasta === null ? `${desde}-mas` : `${desde}-${hasta}`,
    desde,
    hasta,
  };
});
export type Tramo = (typeof TRAMOS)[number];

export const PROCESOS_POR_PAGINA = 20;
export const GRUPOS_POR_PAGINA = 10;
export const MAX_PAGINA = 50;
export const MAX_FILAS_CSV = 10_000;

export interface FiltrosAnalisis {
  q: string | null;
  /** NIT de la entidad compradora. */
  entidad: string | null;
  /** GCUC de la unidad compradora. */
  unidad: string | null;
  modalidad: string | null;
  /** categoria_aprox: deducido del UNSPSC, no es la categoría oficial. */
  rubro: string | null;
  departamento: string | null;
  /** supplier_id del proveedor. */
  proveedor: string | null;
  codigoIgss: string | null;
  /** Mes de publicación, AAAA-MM. */
  desde: string | null;
  hasta: string | null;
  /** Clave de un tramo del histograma: solo filtra la tabla de procesos. */
  dias: string | null;
  pestana: Pestana;
  pagina: number;
}

/** Parámetros de la URL, en el orden de las fichas. */
export const CLAVES_FILTRO = [
  "q",
  "entidad",
  "unidad",
  "modalidad",
  "rubro",
  "departamento",
  "proveedor",
  "codigo_igss",
  "desde",
  "hasta",
] as const;
export type ClaveFiltro = (typeof CLAVES_FILTRO)[number];

const texto = (campo: string, max: number) =>
  z
    .string()
    .max(max, `${campo} admite hasta ${max} caracteres`)
    // Postgres no acepta el carácter nulo en texto.
    .refine((valor) => !valor.includes("\0"), `Revisa ${campo}`)
    .nullable();

const clave = (campo: string, explicacion: string) =>
  z
    .string()
    .regex(/^[0-9A-Za-z][0-9A-Za-z-]{0,39}$/, `Revisa ${campo}: ${explicacion}`)
    .nullable();

const mes = (campo: string) =>
  z
    .string()
    .regex(
      /^\d{4}-(0[1-9]|1[0-2])$/,
      `${campo} debe ser un mes en formato AAAA-MM`,
    )
    .nullable();

const PAGINA_INVALIDA = `pagina debe ser un entero entre 1 y ${MAX_PAGINA}`;

const esquema = z
  .object({
    q: texto("La pregunta", 200),
    entidad: clave("la entidad", "va su NIT"),
    unidad: clave("la unidad", "va su código GCUC, como 52-2"),
    modalidad: texto("modalidad", 200),
    rubro: texto("rubro", 80),
    departamento: texto("departamento", 60),
    proveedor: clave("el proveedor", "va su identificador, como GT-NIT-123"),
    codigo_igss: z
      .string()
      .regex(/^\d{1,7}$/, "El código IGSS va en números, como 10403")
      .nullable(),
    desde: mes("desde"),
    hasta: mes("hasta"),
    dias: z
      .enum(TRAMOS.map((t) => t.clave) as [string, ...string[]], {
        errorMap: () => ({ message: "Revisa el tramo de días" }),
      })
      .nullable(),
    pestana: z.enum(PESTANAS, {
      errorMap: () => ({
        message: "pestana debe ser procesos, unidad, proveedor o producto",
      }),
    }),
    // Solo dígitos: Number() aceptaría 1e1 y 0x10.
    pagina: z
      .string()
      .regex(/^[1-9]\d{0,2}$/, PAGINA_INVALIDA)
      .transform(Number)
      .refine((n) => n <= MAX_PAGINA, PAGINA_INVALIDA),
  })
  .superRefine((valor, ctx) => {
    if (
      valor.desde !== null &&
      valor.hasta !== null &&
      valor.desde > valor.hasta
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["desde"],
        message: "El mes desde no puede ser posterior a hasta",
      });
    }
  });

export type ResultadoAnalisis =
  { ok: true; filtros: FiltrosAnalisis } | { ok: false; error: string };

/** Filtros de /analisis desde la URL. Un error se puede mostrar tal cual. */
export function leerAnalisis(search: URLSearchParams): ResultadoAnalisis {
  const todas = [...CLAVES_FILTRO, "dias", "pestana", "pagina"];
  for (const nombre of todas) {
    if (search.getAll(nombre).length > 1) {
      return { ok: false, error: `El parámetro ${nombre} va una sola vez` };
    }
  }
  const uno = (nombre: string) => search.get(nombre)?.trim() || null;
  const parsed = esquema.safeParse({
    ...Object.fromEntries(todas.map((nombre) => [nombre, uno(nombre)])),
    pestana: uno("pestana") ?? "procesos",
    pagina: uno("pagina") ?? "1",
  });
  if (!parsed.success) {
    const mensajes = parsed.error.issues.map((issue) => issue.message);
    return { ok: false, error: [...new Set(mensajes)].join(". ") };
  }
  const d = parsed.data;
  return {
    ok: true,
    filtros: {
      q: d.q,
      entidad: d.entidad,
      unidad: d.unidad,
      modalidad: d.modalidad,
      rubro: d.rubro,
      departamento: d.departamento,
      proveedor: d.proveedor,
      codigoIgss: d.codigo_igss,
      desde: d.desde,
      hasta: d.hasta,
      dias: d.dias,
      pestana: d.pestana,
      pagina: d.pagina,
    },
  };
}

const CAMPO: Record<ClaveFiltro, keyof FiltrosAnalisis> = {
  q: "q",
  entidad: "entidad",
  unidad: "unidad",
  modalidad: "modalidad",
  rubro: "rubro",
  departamento: "departamento",
  proveedor: "proveedor",
  codigo_igss: "codigoIgss",
  desde: "desde",
  hasta: "hasta",
};

export function valorFiltro(
  filtros: FiltrosAnalisis,
  nombre: ClaveFiltro,
): string | null {
  return filtros[CAMPO[nombre]] as string | null;
}

/**
 * Consulta de la URL con `cambios` aplicados (null quita). Sin pestaña
 * «procesos» ni página 1, que son lo de siempre.
 */
export function consultaAnalisis(
  filtros: FiltrosAnalisis,
  cambios: Partial<
    Record<ClaveFiltro | "dias" | "pestana" | "pagina", string | null>
  > = {},
): string {
  const search = new URLSearchParams();
  const poner = (nombre: string, valor: string | null) => {
    const final =
      nombre in cambios ? cambios[nombre as keyof typeof cambios] : valor;
    if (final !== null && final !== undefined && final !== "") {
      search.set(nombre, final);
    }
  };
  for (const nombre of CLAVES_FILTRO) {
    poner(nombre, valorFiltro(filtros, nombre));
  }
  poner("dias", filtros.dias);
  poner("pestana", filtros.pestana === "procesos" ? null : filtros.pestana);
  poner("pagina", filtros.pagina === 1 ? null : String(filtros.pagina));
  if (search.get("pestana") === "procesos") {
    search.delete("pestana");
  }
  if (search.get("pagina") === "1") {
    search.delete("pagina");
  }
  return search.toString();
}

export function tramoDe(claveTramo: string | null): Tramo | null {
  return TRAMOS.find((t) => t.clave === claveTramo) ?? null;
}

// ─── SQL ────────────────────────────────────────────────────────────────────

const VIGENTE = `a.status_detail IS DISTINCT FROM 'Inhabilitado'`;

/**
 * Universo: adjudicado (sin contar las canceladas) y con días en evaluación,
 * es decir, con cierre de ofertas deducido. Mismo predicado que el índice.
 */
export const UNIVERSO = `t.adjudicado AND t.dias_evaluacion IS NOT NULL`;

/**
 * Procesos del universo que cumplen los filtros. $1 q, $2 entidad, $3 unidad,
 * $4 modalidad, $5 rubro, $6 departamento, $7 proveedor, $8 código IGSS,
 * $9 desde, $10 hasta (mes de publicación). Con los parámetros conocidos al
 * planear (sentencia sin nombre), los `IS NULL` se pliegan. El universo es el
 * predicado de tenders_analisis_idx (0008), que incluye todas estas columnas:
 * se lee solo el índice.
 */
const FILTRADOS = `
f AS MATERIALIZED (
  SELECT
    t.nog,
    t.cierre_ofertas,
    t.unit_gcuc,
    t.codigo_igss,
    t.dias_evaluacion AS dias,
    -- 0 ofertas en un proceso adjudicado no es un dato: es que no se publicó.
    nullif(t.n_ofertas, 0) AS ofertas,
    t.monto_adjudicado_gtq AS monto
  FROM tenders AS t
  WHERE ${UNIVERSO}
    AND ($1::text IS NULL
      OR t.search @@ websearch_to_tsquery('spanish', unaccent($1::text)))
    AND ($2::text IS NULL OR t.buyer_nit = $2::text)
    AND ($3::text IS NULL OR t.unit_gcuc = $3::text)
    AND ($4::text IS NULL OR t.method_detail = $4::text)
    AND ($5::text IS NULL OR t.categoria_aprox = $5::text)
    AND ($6::text IS NULL OR t.department = $6::text)
    AND ($7::text IS NULL OR EXISTS (
      SELECT 1 FROM awards AS a
      WHERE a.nog = t.nog AND a.supplier_id = $7::text AND ${VIGENTE}
    ))
    AND ($8::text IS NULL OR t.codigo_igss = $8::text)
    AND ($9::text IS NULL OR t.date_published
      >= (($9::text || '-01')::date::timestamp AT TIME ZONE 'America/Guatemala'))
    AND ($10::text IS NULL OR t.date_published
      < ((($10::text || '-01')::date + interval '1 month')::timestamp
          AT TIME ZONE 'America/Guatemala'))
)`;

function valores(filtros: FiltrosAnalisis): unknown[] {
  return [
    filtros.q,
    filtros.entidad,
    filtros.unidad,
    filtros.modalidad,
    filtros.rubro,
    filtros.departamento,
    filtros.proveedor,
    filtros.codigoIgss,
    filtros.desde,
    filtros.hasta,
  ];
}

/** Mediana solo con MINIMO_PARA_MEDIANA o más valores. */
function mediana(col: string, p = 0.5): string {
  return `CASE WHEN count(${col}) >= ${MINIMO_PARA_MEDIANA}
    THEN percentile_cont(${p}) WITHIN GROUP (ORDER BY ${col})::float8 END`;
}

function cifraJson(col: string): string {
  return `json_build_object(
    'n', count(${col}),
    'mediana', ${mediana(col)},
    'p25', ${mediana(col, 0.25)},
    'p75', ${mediana(col, 0.75)},
    'minimo', min(${col})::float8,
    'maximo', max(${col})::float8
  )`;
}

/** Una cifra del resumen. Con menos de 5 valores, sin mediana ni percentiles. */
export interface CifraAnalisis {
  n: number;
  mediana: number | null;
  p25: number | null;
  p75: number | null;
  minimo: number | null;
  maximo: number | null;
}

export interface ResumenAnalisis {
  /** Procesos del universo que cumplen los filtros. */
  n: number;
  dias: CifraAnalisis;
  ofertas: CifraAnalisis;
  /** Montos en quetzales; se muestran sin centavos. */
  monto: CifraAnalisis;
  /** Grupos de cada pestaña: las pestañas muestran estos conteos. */
  grupos: { unidad: number; proveedor: number; producto: number };
  /** `q` solo trae palabras comunes (de, la, para): no se puede buscar. */
  consultaVacia: boolean;
}

export const SQL_RESUMEN = `
WITH ${FILTRADOS}
SELECT
  (SELECT count(*)::int FROM f) AS n,
  (SELECT ${cifraJson("dias")} FROM f) AS dias,
  (SELECT ${cifraJson("ofertas")} FROM f) AS ofertas,
  (SELECT ${cifraJson("monto::float8")} FROM f) AS monto,
  (SELECT count(*)::int FROM (SELECT DISTINCT unit_gcuc FROM f) AS u
   WHERE unit_gcuc IS NOT NULL) AS unidades,
  (SELECT count(*)::int FROM (SELECT DISTINCT codigo_igss FROM f) AS c
   WHERE codigo_igss IS NOT NULL) AS productos,
  (
    SELECT count(*)::int FROM (
      SELECT DISTINCT a.supplier_id
      FROM f JOIN awards AS a ON a.nog = f.nog
      WHERE ${VIGENTE} AND a.supplier_id IS NOT NULL
    ) AS p
  ) AS proveedores,
  $1::text IS NOT NULL
    AND numnode(websearch_to_tsquery('spanish', unaccent($1::text))) = 0
    AS vacia
`;

export async function resumenAnalisis(
  db: Pool,
  filtros: FiltrosAnalisis,
): Promise<ResumenAnalisis> {
  const { rows } = await db.query<{
    n: number;
    dias: CifraAnalisis;
    ofertas: CifraAnalisis;
    monto: CifraAnalisis;
    unidades: number;
    productos: number;
    proveedores: number;
    vacia: boolean;
  }>(SQL_RESUMEN, valores(filtros));
  const fila = rows[0];
  if (fila === undefined) {
    throw new Error("No se pudo resumir el análisis");
  }
  return {
    n: fila.n,
    dias: fila.dias,
    ofertas: fila.ofertas,
    monto: fila.monto,
    grupos: {
      unidad: fila.unidades,
      proveedor: fila.proveedores,
      producto: fila.productos,
    },
    consultaVacia: fila.vacia,
  };
}

export const SQL_HISTOGRAMA = `
WITH ${FILTRADOS}
SELECT
  CASE WHEN dias <= 7 THEN 0
    ELSE least((dias - 1) / 7, ${TRAMOS.length - 1}) END AS i,
  count(*)::int AS n
FROM f
GROUP BY 1
`;

/** Procesos por tramo de días en evaluación; todos los tramos, en orden. */
export async function histogramaDias(
  db: Pool,
  filtros: FiltrosAnalisis,
): Promise<{ tramo: Tramo; n: number }[]> {
  const { rows } = await db.query<{ i: number; n: number }>(
    SQL_HISTOGRAMA,
    valores(filtros),
  );
  return TRAMOS.map((tramo, i) => ({
    tramo,
    n: rows.find((fila) => fila.i === i)?.n ?? 0,
  }));
}

export interface ProcesoFila {
  nog: string;
  ocid: string;
  tipoNumero: string | null;
  titulo: string | null;
  estado: string | null;
  unidad: string | null;
  /** Cierre de ofertas deducido (ISO). */
  cierre: string;
  /** Primera adjudicación (ISO). */
  adjudicacion: string | null;
  diasEvaluacion: number;
  /** null si no se publicaron. */
  ofertas: number | null;
  /** Ofertas con monto en quetzales: decide «una oferta». */
  ofertasGtq: number;
  ofertaMinGtq: string | null;
  ofertaMaxGtq: string | null;
  /** Suma adjudicada exacta, con centavos, sin las canceladas. */
  montoGtq: string | null;
}

export const SQL_PROCESOS = `
WITH ${FILTRADOS},
p AS (
  SELECT nog, cierre_ofertas, dias, count(*) OVER ()::int AS total
  FROM f
  WHERE ($11::int IS NULL OR dias >= $11::int)
    AND ($12::int IS NULL OR dias <= $12::int)
  ORDER BY cierre_ofertas DESC, nog DESC
  LIMIT $13::int
)
SELECT
  p.total,
  t.nog::text AS nog,
  t.ocid,
  t.tipo_numero AS "tipoNumero",
  t.title AS titulo,
  t.status_detail AS estado,
  t.unit_name AS unidad,
  t.cierre_ofertas AS cierre,
  t.fecha_adjudicacion AS adjudicacion,
  p.dias AS "diasEvaluacion",
  nullif(t.n_ofertas, 0) AS ofertas,
  (
    SELECT count(DISTINCT coalesce(b.bid_id, b.id::text))::int
    FROM bids AS b
    WHERE b.nog = t.nog AND b.amount_gtq IS NOT NULL
  ) AS "ofertasGtq",
  t.oferta_min_gtq::text AS "ofertaMinGtq",
  t.oferta_max_gtq::text AS "ofertaMaxGtq",
  t.monto_adjudicado_gtq::text AS "montoGtq"
FROM p
JOIN tenders AS t ON t.nog = p.nog
ORDER BY p.cierre_ofertas DESC, p.nog DESC
`;

/**
 * Procesos filtrados (y por tramo de días si `filtros.dias`), el cierre más
 * reciente primero. `limite` filas desde la primera: «Ver más» pide más.
 */
export async function procesosAnalisis(
  db: Pool,
  filtros: FiltrosAnalisis,
  limite: number,
): Promise<{ total: number; filas: ProcesoFila[] }> {
  const tramo = tramoDe(filtros.dias);
  const { rows } = await db.query<
    Omit<ProcesoFila, "cierre" | "adjudicacion"> & {
      total: number;
      cierre: Date;
      adjudicacion: Date | null;
    }
  >(SQL_PROCESOS, [
    ...valores(filtros),
    tramo?.desde ?? null,
    tramo?.hasta ?? null,
    limite,
  ]);
  return {
    total: rows[0]?.total ?? 0,
    // `total` se queda en cada fila: no estorba y evita copiar columnas.
    filas: rows.map((fila) => ({
      ...fila,
      cierre: fila.cierre.toISOString(),
      adjudicacion: fila.adjudicacion?.toISOString() ?? null,
    })),
  };
}

export type Agrupacion = Exclude<Pestana, "procesos">;

export interface Grupo {
  /** GCUC, supplier_id o código IGSS. */
  clave: string;
  /** Unidad o proveedor; en producto, el título de su proceso más reciente. */
  nombre: string | null;
  /** Procesos (en proveedor, procesos adjudicados al proveedor). */
  n: number;
  /** Medianas solo con 5 o más procesos que publican el dato. */
  dias: number | null;
  ofertas: number | null;
  /** Unidad: mediana del monto. Proveedor: total exacto adjudicado. */
  monto: string | null;
  /** Solo en proveedor: ofertas que presentó en estos procesos. */
  ofertasPresentadas: number | null;
}

export interface Agrupados {
  /** Cuántos grupos hay en total. */
  total: number;
  /** Procesos sin unidad, sin proveedor o sin código IGSS: en ningún grupo. */
  sinGrupo: number;
  grupos: Grupo[];
}

const medianaMonto = `CASE WHEN count(monto) >= ${MINIMO_PARA_MEDIANA}
  THEN round(percentile_cont(0.5) WITHIN GROUP (ORDER BY monto::float8)::numeric)::text END`;

function sqlGrupos(por: Agrupacion): string {
  switch (por) {
    case "unidad":
    case "producto": {
      const col = por === "unidad" ? "unit_gcuc" : "codigo_igss";
      const nombre =
        por === "unidad"
          ? `(SELECT t.unit_name FROM tenders AS t
              WHERE t.unit_gcuc = g.clave AND t.unit_name IS NOT NULL LIMIT 1)`
          : `(SELECT t.title FROM tenders AS t
              WHERE t.codigo_igss = g.clave
              ORDER BY t.date_published DESC NULLS LAST, t.nog DESC LIMIT 1)`;
      return `
WITH ${FILTRADOS},
g AS (
  SELECT
    ${col} AS clave,
    count(*)::int AS n,
    ${mediana("dias")} AS dias,
    ${mediana("ofertas")} AS ofertas,
    ${medianaMonto} AS monto
  FROM f
  WHERE ${col} IS NOT NULL
  GROUP BY 1
)
SELECT
  (SELECT count(*)::int FROM g) AS total,
  (SELECT count(*)::int FROM f WHERE ${col} IS NULL) AS sin_grupo,
  coalesce((
    SELECT json_agg(r ORDER BY r.n DESC, r.clave)
    FROM (
      SELECT g.*, ${nombre} AS nombre, NULL::int AS "ofertasPresentadas"
      FROM g
      ORDER BY g.n DESC, g.clave
      LIMIT $11::int
    ) AS r
  ), '[]'::json) AS grupos`;
    }
    case "proveedor":
      return `
WITH ${FILTRADOS},
adj AS (
  -- Por proveedor y proceso, con hash y no con count(DISTINCT), que ordena.
  SELECT
    a.supplier_id,
    a.nog,
    max(a.supplier_name) AS nombre,
    sum(a.amount_gtq) AS monto
  FROM f JOIN awards AS a ON a.nog = f.nog
  WHERE ${VIGENTE} AND a.supplier_id IS NOT NULL
  GROUP BY 1, 2
),
g AS (
  SELECT
    supplier_id AS clave,
    max(nombre) AS nombre,
    count(*)::int AS n,
    sum(monto)::text AS monto
  FROM adj
  GROUP BY 1
)
SELECT
  (SELECT count(*)::int FROM g) AS total,
  (SELECT count(*)::int FROM f
   WHERE NOT EXISTS (SELECT 1 FROM adj WHERE adj.nog = f.nog)) AS sin_grupo,
  coalesce((
    SELECT json_agg(r ORDER BY r.n DESC, r.clave)
    FROM (
      SELECT
        g.*,
        NULL::float8 AS dias,
        NULL::float8 AS ofertas,
        (
          SELECT count(DISTINCT (b.nog, coalesce(b.bid_id, b.id::text)))::int
          FROM bids AS b
          WHERE b.tenderer_id = g.clave AND b.nog IN (SELECT nog FROM f)
        ) AS "ofertasPresentadas"
      FROM g
      ORDER BY g.n DESC, g.clave
      LIMIT $11::int
    ) AS r
  ), '[]'::json) AS grupos`;
    default: {
      const agotado: never = por;
      throw new Error(`Agrupación no contemplada: ${String(agotado)}`);
    }
  }
}

export const SQL_GRUPOS = {
  unidad: sqlGrupos("unidad"),
  proveedor: sqlGrupos("proveedor"),
  producto: sqlGrupos("producto"),
} as const;

/** Los `limite` grupos con más procesos, y cuántos hay en total. */
export async function agruparPor(
  db: Pool,
  filtros: FiltrosAnalisis,
  por: Agrupacion,
  limite: number,
): Promise<Agrupados> {
  const { rows } = await db.query<{
    total: number;
    sin_grupo: number;
    grupos: Grupo[];
  }>(SQL_GRUPOS[por], [...valores(filtros), limite]);
  const fila = rows[0];
  if (fila === undefined) {
    throw new Error("No se pudo agrupar el análisis");
  }
  return {
    total: fila.total,
    sinGrupo: fila.sin_grupo,
    grupos: fila.grupos.map((g) => ({
      clave: g.clave,
      nombre: g.nombre,
      n: g.n,
      dias: g.dias,
      ofertas: g.ofertas,
      monto: g.monto,
      ofertasPresentadas: g.ofertasPresentadas,
    })),
  };
}

// ─── Opciones de los filtros ────────────────────────────────────────────────

export interface Opcion {
  valor: string;
  nombre: string;
}

export interface OpcionesAnalisis {
  entidades: Opcion[];
  unidades: Opcion[];
  proveedores: Opcion[];
  modalidades: string[];
  rubros: string[];
  departamentos: string[];
  /** Meses cargados (AAAA-MM), del más antiguo al más reciente. */
  meses: string[];
}

/**
 * Valores distintos de `tabla.col` saltando de uno al siguiente por su índice
 * (como sqlDistintos en consultas.ts), con un nombre por valor.
 */
function sqlSaltos(tabla: string, col: string, nombre: string | null): string {
  const conNombre =
    nombre === null
      ? "v.valor AS nombre"
      : `(SELECT x.${nombre} FROM ${tabla} AS x
          WHERE x.${col} = v.valor AND x.${nombre} IS NOT NULL LIMIT 1) AS nombre`;
  return `WITH RECURSIVE v AS (
      SELECT min(${col}) AS valor FROM ${tabla}
      UNION ALL
      SELECT (SELECT min(t.${col}) FROM ${tabla} AS t WHERE t.${col} > v.valor)
      FROM v
      WHERE v.valor IS NOT NULL
    )
    SELECT v.valor, ${conNombre}
    FROM v
    WHERE v.valor IS NOT NULL AND btrim(v.valor) <> ''`;
}

export const SQL_OPCIONES = {
  entidades: sqlSaltos("tenders", "buyer_nit", "buyer_name"),
  unidades: sqlSaltos("tenders", "unit_gcuc", "unit_name"),
  proveedores: sqlSaltos("awards", "supplier_id", "supplier_name"),
  modalidades: sqlSaltos("tenders", "method_detail", null),
  rubros: sqlSaltos("tenders", "categoria_aprox", null),
  departamentos: sqlSaltos("tenders", "department", null),
  meses: `SELECT DISTINCT month AS valor, month AS nombre FROM etl_runs WHERE status = 'ok'`,
} as const;

const CACHE_OPCIONES_MS = 10 * 60 * 1000;
let cacheOpciones: { en: number; opciones: OpcionesAnalisis } | undefined;
let opcionesEnCurso: Promise<OpcionesAnalisis> | undefined;

export function vaciarCacheOpcionesAnalisis(): void {
  cacheOpciones = undefined;
  opcionesEnCurso = undefined;
}

/** Valores para los filtros; en caché 10 minutos, como listarOpciones. */
export async function opcionesAnalisis(
  db: Pool,
  ahora = Date.now(),
): Promise<OpcionesAnalisis> {
  if (
    cacheOpciones !== undefined &&
    ahora - cacheOpciones.en < CACHE_OPCIONES_MS
  ) {
    return cacheOpciones.opciones;
  }
  if (opcionesEnCurso !== undefined) {
    return opcionesEnCurso;
  }
  const trabajo = consultarOpciones(db).then((opciones) => {
    cacheOpciones = { en: ahora, opciones };
    return opciones;
  });
  opcionesEnCurso = trabajo;
  try {
    return await trabajo;
  } finally {
    if (opcionesEnCurso === trabajo) {
      opcionesEnCurso = undefined;
    }
  }
}

async function consultarOpciones(db: Pool): Promise<OpcionesAnalisis> {
  // En serie: en producción el pool tiene una conexión.
  const leer = async (sql: string) =>
    (await db.query<{ valor: string; nombre: string | null }>(sql)).rows.map(
      (fila) => ({ valor: fila.valor, nombre: fila.nombre ?? fila.valor }),
    );
  const porNombre = (a: Opcion, b: Opcion) =>
    a.nombre.localeCompare(b.nombre, "es") || a.valor.localeCompare(b.valor);
  const solo = (lista: Opcion[]) =>
    lista.map((o) => o.valor).sort((a, b) => a.localeCompare(b, "es"));
  const entidades = (await leer(SQL_OPCIONES.entidades)).sort(porNombre);
  const unidades = (await leer(SQL_OPCIONES.unidades)).sort(porNombre);
  const proveedores = (await leer(SQL_OPCIONES.proveedores)).sort(porNombre);
  const modalidades = solo(await leer(SQL_OPCIONES.modalidades));
  const rubros = solo(await leer(SQL_OPCIONES.rubros));
  const departamentos = solo(await leer(SQL_OPCIONES.departamentos));
  const meses = solo(await leer(SQL_OPCIONES.meses));
  return {
    entidades,
    unidades,
    proveedores,
    modalidades,
    rubros,
    departamentos,
    meses,
  };
}

function plano(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("es-GT");
}

/**
 * Hasta `max` opciones cuyo nombre (o valor) contiene todas las palabras de
 * `texto`, sin distinguir tildes; primero las que empiezan así.
 */
export function sugerir(lista: Opcion[], texto: string, max = 8): Opcion[] {
  const palabras = plano(texto)
    .split(/\s+/u)
    .filter((p) => p !== "");
  if (palabras.length === 0) {
    return [];
  }
  const inicio: Opcion[] = [];
  const resto: Opcion[] = [];
  for (const opcion of lista) {
    const nombre = plano(`${opcion.nombre} ${opcion.valor}`);
    if (palabras.every((p) => nombre.includes(p))) {
      (nombre.startsWith(palabras[0] ?? "") ? inicio : resto).push(opcion);
      if (inicio.length >= max) {
        break;
      }
    }
  }
  return [...inicio, ...resto].slice(0, max);
}

// ─── CSV ────────────────────────────────────────────────────────────────────

export const COLUMNAS_CSV = [
  "Número",
  "Tipo",
  "ocid",
  "Qué se compró",
  "Estado",
  "Unidad",
  "Cierre de ofertas (deducido)",
  "Adjudicación",
  "Días en evaluación",
  "Ofertas",
  "Oferta más baja (GTQ)",
  "Oferta más alta (GTQ)",
  "Adjudicado (GTQ)",
] as const;

function celda(valor: string | number | null): string {
  if (valor === null) {
    return "";
  }
  const textoCelda = String(valor);
  return /[",\r\n]/.test(textoCelda)
    ? `"${textoCelda.replaceAll('"', '""')}"`
    : textoCelda;
}

/**
 * Texto que Excel tomaría como fórmula (empieza con =, +, -, @, tabulador o
 * retorno de carro): un apóstrofo delante lo deja como texto.
 */
function textoCsv(valor: string | null): string | null {
  return valor !== null && /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
}

/** «2026-09-25 08:01», en Guatemala (UTC-6 todo el año). */
function fechaCsv(iso: string | null): string | null {
  if (iso === null) {
    return null;
  }
  return new Date(new Date(iso).getTime() - 6 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
}

/**
 * CSV de los procesos: UTF-8 con BOM (Excel), separador coma, fin de línea
 * CRLF. Línea 1: fecha de corte y fuente (y aviso si se cortó). Línea 2: los
 * filtros. Después, el encabezado y una fila por proceso.
 */
export function aCsv(
  filas: ProcesoFila[],
  meta: { corte: string; filtros: string; total: number },
): string {
  const cortado =
    meta.total > filas.length
      ? ` Se incluyen los primeros ${filas.length.toLocaleString("en-US")} de ${meta.total.toLocaleString("en-US")} procesos: agrega filtros para bajar el resto.`
      : "";
  const lineas = [
    celda(
      // «3:20 a. m.» ya termina en punto.
      `# Radar Guatecompras. Datos al ${meta.corte}${meta.corte.endsWith(".") ? "" : "."} Fuente: datos abiertos OCDS de Guatecompras.${cortado}`,
    ),
    celda(`# Filtros: ${meta.filtros}`),
    COLUMNAS_CSV.map(celda).join(","),
    ...filas.map((f) =>
      [
        f.nog,
        f.tipoNumero === "NPG" ? "NPG" : "NOG",
        f.ocid,
        textoCsv(f.titulo === null ? null : limpiarTitulo(f.titulo)),
        textoCsv(f.estado),
        textoCsv(f.unidad),
        fechaCsv(f.cierre),
        fechaCsv(f.adjudicacion),
        f.diasEvaluacion,
        f.ofertas,
        f.ofertaMinGtq,
        f.ofertaMaxGtq,
        f.montoGtq,
      ]
        .map(celda)
        .join(","),
    ),
  ];
  return `﻿${lineas.join("\r\n")}\r\n`;
}
