import { VENTANAS } from "./modalidades";
import type { Pool } from "pg";
import { z } from "zod";
import { MINIMO_PARA_MEDIANA } from "./estimacion";
import { recortar } from "./formato";
import { limpiarTitulo } from "./titulo";

/**
 * Explorar en Análisis, sobre los NOG cargados. Cifras, histograma, tabla y
 * pestañas usan los procesos adjudicados (con una adjudicación no cancelada)
 * con días en evaluación, es decir, con cierre de ofertas deducido: así la
 * tabla tiene cada fila con que se calculan las cifras. Todas las consultas
 * leen tenders_analisis_idx (0010). Los CSV usan todos los adjudicados
 * (UNIVERSO_CSV).
 */

export const PESTANAS = [
  "procesos",
  "unidad",
  "proveedor",
  "producto",
  "cercanas",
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

/**
 * «Compras cercanas» (compras-cercanas.ts): días máximos entre una compra y
 * la anterior del grupo. 0 (mismo día) es lo de siempre; 7 en la URL con
 * ventana=7.
 */
export { VENTANAS };
export type Ventana = (typeof VENTANAS)[number];

export const PROCESOS_POR_PAGINA = 20;
export const GRUPOS_POR_PAGINA = 10;
export const MAX_PAGINA = 50;
/**
 * Tope de procesos del CSV. Con 10,000, IGSS + compra directa + noviembre
 * (11,237 procesos) ya se cortaba; un trimestre del IGSS ronda 35,000. La web
 * lo manda por partes (Vercel no limita el tamaño de una respuesta en
 * streaming; sin streaming, 4.5 MB).
 */
export const MAX_FILAS_CSV = 50_000;
/** Procesos por consulta al armar el CSV. */
export const LOTE_CSV = 2_000;
/**
 * Bytes por proceso del CSV, para el tamaño aproximado del menú: 473 una fila
 * por proceso y 429 por proveedor adjudicado (fixture de nov 2026, 38 procesos).
 */
export const BYTES_POR_PROCESO_CSV = 470;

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
  /** Solo para «Compras cercanas». */
  ventana: Ventana;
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

// Los errores se muestran a quien abrió el enlace (y a la API): en palabras de
// la página, sin nombres de parámetros.
const texto = (campo: string, max: number) =>
  z
    .string()
    .max(max, `${mayuscula(campo)} admite hasta ${max} caracteres`)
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
      `${mayuscula(campo)} va como año y mes, por ejemplo 2026-11`,
    )
    .nullable();

const PAGINA_INVALIDA = `La página va de la 1 a la ${MAX_PAGINA}`;

const NOMBRES_FILTRO: Record<string, string> = {
  q: "la pregunta",
  entidad: "la entidad",
  unidad: "la unidad",
  modalidad: "la modalidad",
  rubro: "el rubro",
  departamento: "el departamento",
  proveedor: "el proveedor",
  codigo_igss: "el código IGSS",
  desde: "el mes desde",
  hasta: "el mes hasta",
  dias: "el tramo de días",
  pestana: "la pestaña",
  pagina: "la página",
  ventana: "la ventana de compras cercanas",
};

function mayuscula(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase("es") + texto.slice(1);
}

const esquema = z
  .object({
    q: texto("la pregunta", 200),
    entidad: clave("la entidad", "va su NIT"),
    unidad: clave("la unidad", "va su código GCUC, como 52-2"),
    modalidad: texto("la modalidad", 200),
    rubro: texto("el rubro", 80),
    departamento: texto("el departamento", 60),
    proveedor: clave("el proveedor", "va su identificador, como GT-NIT-123"),
    codigo_igss: z
      .string()
      .regex(/^\d{1,7}$/, "El código IGSS va en números, como 10403")
      .nullable(),
    desde: mes("el mes desde"),
    hasta: mes("el mes hasta"),
    dias: z
      .enum(TRAMOS.map((t) => t.clave) as [string, ...string[]], {
        error: "Revisa el tramo de días",
      })
      .nullable(),
    pestana: z.enum(PESTANAS, {
      error: (issue) =>
        `La pestaña “${recortar(String(issue.input))}” no existe`,
    }),
    // Solo dígitos: Number() aceptaría 1e1 y 0x10.
    pagina: z
      .string()
      .regex(/^[1-9]\d{0,2}$/, PAGINA_INVALIDA)
      .transform(Number)
      .refine((n) => n <= MAX_PAGINA, PAGINA_INVALIDA),
    ventana: z
      .enum(["0", "7"], {
        error: "Las compras cercanas se ven del mismo día o de hasta 7 días",
      })
      .transform((v) => Number(v) as Ventana),
  })
  .superRefine((valor, ctx) => {
    if (
      valor.desde !== null &&
      valor.hasta !== null &&
      valor.desde > valor.hasta
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["desde"],
        message: "El mes desde no puede ser posterior al mes hasta",
      });
    }
  });

export type ResultadoAnalisis =
  { ok: true; filtros: FiltrosAnalisis } | { ok: false; error: string };

/** Filtros de /analisis desde la URL. Un error se puede mostrar tal cual. */
export function leerAnalisis(search: URLSearchParams): ResultadoAnalisis {
  const todas = [...CLAVES_FILTRO, "dias", "pestana", "pagina", "ventana"];
  for (const nombre of todas) {
    if (search.getAll(nombre).length > 1) {
      return {
        ok: false,
        error: `El enlace trae dos veces ${NOMBRES_FILTRO[nombre] ?? nombre}`,
      };
    }
  }
  const uno = (nombre: string) => search.get(nombre)?.trim() || null;
  const parsed = esquema.safeParse({
    ...Object.fromEntries(todas.map((nombre) => [nombre, uno(nombre)])),
    pestana: uno("pestana") ?? "procesos",
    pagina: uno("pagina") ?? "1",
    ventana: uno("ventana") ?? "0",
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
      ventana: d.ventana,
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
    Record<
      ClaveFiltro | "dias" | "pestana" | "pagina" | "ventana",
      string | null
    >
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
  poner("ventana", filtros.ventana === 0 ? null : String(filtros.ventana));
  if (search.get("pestana") === "procesos") {
    search.delete("pestana");
  }
  if (search.get("pagina") === "1") {
    search.delete("pagina");
  }
  if (search.get("ventana") === "0") {
    search.delete("ventana");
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
 * Universo de los CSV: todos los adjudicados. Sin el cierre deducido quedaban
 * fuera modalidades enteras (artículo 54, casos de excepción, arrendamientos);
 * el analista los necesita en su base. Medición en el PR de feat/analisis-csv.
 */
export const UNIVERSO_CSV = `t.adjudicado`;

/**
 * Procesos de `universo` que cumplen los filtros. $1 q, $2 entidad, $3 unidad,
 * $4 modalidad, $5 rubro, $6 departamento, $7 proveedor, $8 código IGSS,
 * $9 desde, $10 hasta (mes de publicación). Con los parámetros conocidos al
 * planear (sentencia sin nombre), los `IS NULL` se pliegan. Los dos universos
 * (UNIVERSO y UNIVERSO_CSV) caen dentro del predicado de tenders_analisis_idx
 * (0010), que incluye todas estas columnas: se lee solo el índice.
 */
function filtrados(universo: string): string {
  return `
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
  WHERE ${condiciones(universo)}
)`;
}

/**
 * El WHERE de `filtrados`. `busqueda` cambia la condición de $1: las cuentas
 * por palabra (SQL_PALABRAS) buscan cada palabra con los mismos filtros.
 */
function condiciones(
  universo: string,
  busqueda = `($1::text IS NULL
      OR t.search @@ websearch_to_tsquery('spanish', unaccent($1::text)))`,
): string {
  return `${universo}
    AND ${busqueda}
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
          AT TIME ZONE 'America/Guatemala'))`;
}

const FILTRADOS = filtrados(UNIVERSO);

/** Los parámetros $1 a $10 de los filtros (también en compras-cercanas.ts). */
export function valores(filtros: FiltrosAnalisis): unknown[] {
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

// ─── Sin resultados: palabras sueltas y entidad ─────────────────────────────

/** Palabras que se cuentan por separado cuando la búsqueda da 0. */
export const MAX_PALABRAS = 4;

/**
 * Palabras de `q` para probarlas solas: sin signos ni OR, sin repetir. Las
 * palabras vacías (de, el, en) se quedan: SQL_PALABRAS las descarta como lo
 * hace Postgres al buscar.
 */
export function palabrasDe(q: string): string[] {
  const vistas = new Set<string>();
  return q.split(/[^\p{L}\p{N}]+/u).filter((p) => {
    const clave = plano(p);
    if (p === "" || p === "OR" || vistas.has(clave)) {
      return false;
    }
    vistas.add(clave);
    return true;
  });
}

/**
 * Las palabras que vale la pena probar solas: sin las de menos de 3 letras
 * (de, el, en, 2) ni las que son solo números (años, cantidades).
 */
export function palabrasParaProbar(q: string): string[] {
  return palabrasDe(q).filter(
    (p) => [...p].length >= 3 && !/^\p{N}+$/u.test(p),
  );
}

/**
 * Procesos de cada palabra sola ($1, un arreglo) con los demás filtros ($2 a
 * $10), por el índice de búsqueda. Solo las MAX_PALABRAS primeras que Postgres
 * puede buscar; la de más procesos primero.
 */
export const SQL_PALABRAS = `
WITH p AS (
  SELECT u.palabra, u.i,
    websearch_to_tsquery('spanish', unaccent(u.palabra)) AS consulta
  FROM unnest($1::text[]) WITH ORDINALITY AS u(palabra, i)
),
b AS (
  SELECT * FROM p WHERE numnode(consulta) > 0 ORDER BY i LIMIT ${MAX_PALABRAS}
)
SELECT b.palabra, (
  SELECT count(*)::int FROM tenders AS t
  WHERE ${condiciones(UNIVERSO, "t.search @@ b.consulta")}
) AS n
FROM b
ORDER BY n DESC, b.i`;

/** Las palabras de `filtros.q` que dan procesos solas, la de más primero. */
export async function palabrasConResultados(
  db: Pool,
  filtros: FiltrosAnalisis,
): Promise<{ palabra: string; n: number }[]> {
  const palabras = palabrasParaProbar(filtros.q ?? "");
  if (palabras.length === 0) {
    return [];
  }
  const { rows } = await db.query<{ palabra: string; n: number }>(
    SQL_PALABRAS,
    [palabras, ...valores(filtros).slice(1)],
  );
  return rows.filter((r) => r.n > 0);
}

/**
 * Una entidad cuyo nombre trae una de `palabras` como palabra entera (sigla
 * como «-IGSS-» o nombre como «Salud»), si es la única que la trae. `sigla`
 * es la palabra tal como viene en el nombre si va tras «-» o «(», o null.
 */
export function entidadEnPalabras(
  palabras: string[],
  entidades: Opcion[],
): { valor: string; nombre: string; sigla: string | null } | null {
  for (const palabra of palabras) {
    const clave = plano(palabra);
    if (clave.length < 3) {
      continue;
    }
    const con = entidades.filter((e) =>
      palabrasDe(e.nombre).some((p) => plano(p) === clave),
    );
    const [unica] = con;
    if (con.length === 1 && unica !== undefined) {
      const hallada = [...unica.nombre.matchAll(/[\p{L}\p{N}]+/gu)].find(
        (m) => plano(m[0]) === clave,
      );
      const antes = unica.nombre.slice(0, hallada?.index ?? 0).trimEnd();
      return {
        ...unica,
        sigla:
          hallada !== undefined && /[-(]$/u.test(antes) ? hallada[0] : null,
      };
    }
  }
  return null;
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
  /** Entidad compradora (buyer_name). */
  entidad: string | null;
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
  t.buyer_name AS entidad,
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

export type Agrupacion = Exclude<Pestana, "procesos" | "cercanas">;

export interface Grupo {
  /** GCUC, supplier_id o código IGSS. */
  clave: string;
  /** Unidad o proveedor; en producto, el título de su proceso más reciente. */
  nombre: string | null;
  /** Solo en unidad: su entidad compradora. */
  entidad: string | null;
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
      const entidad =
        por === "unidad"
          ? `(SELECT t.buyer_name FROM tenders AS t
              WHERE t.unit_gcuc = g.clave AND t.buyer_name IS NOT NULL LIMIT 1)`
          : "NULL::text";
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
      SELECT g.*, ${nombre} AS nombre, ${entidad} AS entidad, NULL::int AS "ofertasPresentadas"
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
        NULL::text AS entidad,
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
      entidad: g.entidad,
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
let cacheRubros: { en: number; rubros: string[] } | undefined;
let rubrosEnCurso: Promise<string[]> | undefined;

export function vaciarCacheOpcionesAnalisis(): void {
  cacheOpciones = undefined;
  opcionesEnCurso = undefined;
  cacheRubros = undefined;
  rubrosEnCurso = undefined;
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

async function consultarRubros(db: Pool, ahora: number): Promise<string[]> {
  if (cacheRubros !== undefined && ahora - cacheRubros.en < CACHE_OPCIONES_MS) {
    return cacheRubros.rubros;
  }
  if (rubrosEnCurso !== undefined) {
    return rubrosEnCurso;
  }
  const trabajo = db
    .query<{ valor: string }>(SQL_OPCIONES.rubros)
    .then(({ rows }) =>
      rows.map((fila) => fila.valor).sort((a, b) => a.localeCompare(b, "es")),
    );
  rubrosEnCurso = trabajo;
  try {
    const rubros = await trabajo;
    if (rubrosEnCurso === trabajo) {
      cacheRubros = { en: ahora, rubros };
    }
    return rubros;
  } finally {
    if (rubrosEnCurso === trabajo) {
      rubrosEnCurso = undefined;
    }
  }
}

/**
 * Para la bandeja y las alertas: los rubros (en caché 10 minutos) y el nombre
 * de las unidades elegidas. Sin las listas de entidades, unidades y
 * proveedores de opcionesAnalisis, que en producción tardan casi 2 s.
 */
export async function opcionesDeBandeja(
  db: Pool,
  unidades: readonly string[],
  ahora = Date.now(),
): Promise<{ rubros: string[]; unidades: Opcion[] }> {
  const rubros = await consultarRubros(db, ahora);
  if (unidades.length === 0) {
    return { rubros, unidades: [] };
  }
  const { rows } = await db.query<Opcion>(
    `SELECT u.valor, coalesce((
       SELECT x.unit_name FROM tenders AS x
       WHERE x.unit_gcuc = u.valor AND x.unit_name IS NOT NULL LIMIT 1
     ), u.valor) AS nombre
     FROM unnest($1::text[]) WITH ORDINALITY AS u(valor, i)
     ORDER BY u.i`,
    [[...unidades]],
  );
  return { rubros, unidades: rows };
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

/**
 * Formatos del CSV: ?por=proceso (lo de siempre), ?por=adjudicacion o
 * ?por=grupo (una fila por compra de «Compras cercanas»).
 */
export const FORMATOS_CSV = ["proceso", "adjudicacion", "grupo"] as const;
export type FormatoCsv = (typeof FORMATOS_CSV)[number];

const esquemaFormato = z.enum(FORMATOS_CSV, {
  error: (issue) =>
    `El formato de CSV “${recortar(String(issue.input))}” no existe`,
});

export function leerFormatoCsv(
  search: URLSearchParams,
): { ok: true; por: FormatoCsv } | { ok: false; error: string } {
  if (search.getAll("por").length > 1) {
    return { ok: false, error: "El enlace trae dos veces el formato del CSV" };
  }
  const parsed = esquemaFormato.safeParse(
    search.get("por")?.trim() || "proceso",
  );
  return parsed.success
    ? { ok: true, por: parsed.data }
    : {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Revisa el formato del CSV",
      };
}

/** NIT tal como lo escribe la SAT: «GT-NIT-620015K» → «620015K». */
export function nitSinPrefijo(supplierId: string | null): string | null {
  return supplierId?.replace(/^GT-NIT-/, "") ?? null;
}

/** Una fila del CSV por proceso. */
export interface FilaCsvProceso {
  nog: string;
  ocid: string;
  tipoNumero: string | null;
  titulo: string | null;
  estado: string | null;
  unidad: string | null;
  entidad: string | null;
  departamento: string | null;
  modalidad: string | null;
  codigoIgss: string | null;
  /** ISO. */
  publicado: string | null;
  /** Cierre de ofertas deducido (ISO); null si no se pudo deducir. */
  cierre: string | null;
  adjudicacion: string | null;
  /** supplier_id de los proveedores vigentes, en el mismo orden que nombres. */
  proveedores: { id: string | null; nombre: string | null }[];
  diasEvaluacion: number | null;
  ofertas: number | null;
  ofertaMinGtq: string | null;
  ofertaMaxGtq: string | null;
  montoGtq: string | null;
  /** Grupos de compras cercanas del NOG, por ventana (« | » si hay varios). */
  grupoMismoDia: string | null;
  grupo7Dias: string | null;
}

/** Una fila del CSV por adjudicación: un proveedor vigente de un proceso. */
export interface FilaCsvAdjudicacion {
  nog: string;
  tipoNumero: string | null;
  publicado: string | null;
  /** Primera fecha de las adjudicaciones de este proveedor en el proceso. */
  adjudicacion: string | null;
  entidad: string | null;
  unidad: string | null;
  departamento: string | null;
  modalidad: string | null;
  codigoIgss: string | null;
  titulo: string | null;
  proveedorId: string | null;
  proveedor: string | null;
  /** Suma exacta, con centavos, de sus adjudicaciones vigentes en el NOG. */
  montoGtq: string | null;
  /** Grupo de compras cercanas de este proveedor en el NOG, por ventana. */
  grupoMismoDia: string | null;
  grupo7Dias: string | null;
}

/** Procesos del CSV ($11 desde, $12 hasta del tramo, $13 límite). */
const CSV_PROCESOS = `
${filtrados(UNIVERSO_CSV)},
p AS (
  SELECT nog, cierre_ofertas, dias, count(*) OVER ()::int AS total
  FROM f
  WHERE ($11::int IS NULL OR dias >= $11::int)
    AND ($12::int IS NULL OR dias <= $12::int)
  ORDER BY cierre_ofertas DESC NULLS LAST, nog DESC
  LIMIT $13::int
)`;

/**
 * Procesos que trae el CSV sin el tope: el menú avisa si pasa de MAX_FILAS_CSV.
 * Cuenta directo sobre tenders, sin materializar `f`: sin filtros es un conteo
 * del índice tenders_analisis_idx (los días van en su INCLUDE).
 */
export const SQL_CSV_TOTAL = `
SELECT count(*)::int AS total
FROM tenders AS t
WHERE ${condiciones(UNIVERSO_CSV)}
  AND ($11::int IS NULL OR t.dias_evaluacion >= $11::int)
  AND ($12::int IS NULL OR t.dias_evaluacion <= $12::int)
`;

export async function totalCsv(
  db: Pool,
  filtros: FiltrosAnalisis,
): Promise<number> {
  const { rows } = await db.query<{ total: number }>(
    SQL_CSV_TOTAL,
    parametrosCsv(filtros, 0).slice(0, 12),
  );
  return rows[0]?.total ?? 0;
}

/** Los NOG del CSV, en orden, y cuántos cumplen los filtros. */
export const SQL_CSV_ORDEN = `
WITH ${CSV_PROCESOS}
SELECT p.total, p.nog::text AS nog
FROM p
ORDER BY p.cierre_ofertas DESC NULLS LAST, p.nog DESC
`;

/**
 * Grupos de compras cercanas (0011) de un NOG en la ventana dada, y de un
 * proveedor si `proveedor` no es null. Los dos CSV los traen.
 */
export function sqlGruposCsv(
  nog: string,
  ventana: number,
  proveedor: string | null,
): string {
  return `(SELECT string_agg(c.grupo, ' | ' ORDER BY c.grupo)
    FROM compras_cercanas AS c
    WHERE c.nog = ${nog} AND c.ventana = ${ventana}${proveedor === null ? "" : ` AND c.supplier_id = ${proveedor}`})`;
}

/** Un lote del CSV: los NOG de $1 en ese orden. */
const LOTE = `p AS (
  SELECT u.nog, u.i FROM unnest($1::bigint[]) WITH ORDINALITY AS u(nog, i)
)`;

/**
 * El proceso de cada NOG por su llave primaria. El LIMIT 1 (nog es la llave,
 * no cambia nada) impide que Postgres aplane la subconsulta: con miles de
 * filas elegía un hash join con Seq Scan de tenders entera.
 */
const TENDER_POR_NOG = `CROSS JOIN LATERAL (
  SELECT * FROM tenders AS x WHERE x.nog = p.nog LIMIT 1
) AS t`;

/**
 * Nombre del proveedor en su adjudicación vigente más reciente del NOG: un
 * proveedor puede aparecer con dos nombres en el mismo proceso.
 */
const NOMBRE_RECIENTE = `(array_agg(a.supplier_name
  ORDER BY a.award_date DESC NULLS LAST, a.id DESC)
  FILTER (WHERE a.supplier_name IS NOT NULL))[1]`;

const COLUMNAS_TENDER = `
  t.nog::text AS nog,
  t.tipo_numero AS "tipoNumero",
  t.title AS titulo,
  t.unit_name AS unidad,
  t.buyer_name AS entidad,
  t.department AS departamento,
  t.method_detail AS modalidad,
  t.codigo_igss AS "codigoIgss",
  t.date_published AS publicado`;

export const SQL_CSV_PROCESOS = `
WITH ${LOTE}
SELECT
  ${COLUMNAS_TENDER},
  t.ocid,
  t.status_detail AS estado,
  t.cierre_ofertas AS cierre,
  t.fecha_adjudicacion AS adjudicacion,
  coalesce((
    SELECT json_agg(json_build_object('id', s.id, 'nombre', s.nombre)
      ORDER BY s.id)
    FROM (
      SELECT a.supplier_id AS id, ${NOMBRE_RECIENTE} AS nombre
      FROM awards AS a
      WHERE a.nog = t.nog AND ${VIGENTE}
      GROUP BY 1
    ) AS s
  ), '[]'::json) AS proveedores,
  t.dias_evaluacion AS "diasEvaluacion",
  nullif(t.n_ofertas, 0) AS ofertas,
  t.oferta_min_gtq::text AS "ofertaMinGtq",
  t.oferta_max_gtq::text AS "ofertaMaxGtq",
  t.monto_adjudicado_gtq::text AS "montoGtq",
  ${sqlGruposCsv("t.nog", 0, null)} AS "grupoMismoDia",
  ${sqlGruposCsv("t.nog", 7, null)} AS "grupo7Dias"
FROM p
${TENDER_POR_NOG}
ORDER BY p.i
`;

/** $2: con filtro de proveedor, solo sus filas. */
export const SQL_CSV_ADJUDICACIONES = `
WITH ${LOTE},
s AS (
  SELECT
    a.nog,
    a.supplier_id,
    ${NOMBRE_RECIENTE} AS nombre,
    min(a.award_date) AS fecha,
    sum(a.amount_gtq) AS monto
  FROM p JOIN awards AS a ON a.nog = p.nog
  WHERE ${VIGENTE} AND ($2::text IS NULL OR a.supplier_id = $2::text)
  GROUP BY 1, 2
)
SELECT
  ${COLUMNAS_TENDER},
  s.fecha AS adjudicacion,
  s.supplier_id AS "proveedorId",
  s.nombre AS proveedor,
  s.monto::text AS "montoGtq",
  ${sqlGruposCsv("t.nog", 0, "s.supplier_id")} AS "grupoMismoDia",
  ${sqlGruposCsv("t.nog", 7, "s.supplier_id")} AS "grupo7Dias"
FROM p
${TENDER_POR_NOG}
JOIN s ON s.nog = p.nog
ORDER BY p.i, s.supplier_id
`;

function iso(fecha: Date | null): string | null {
  return fecha?.toISOString() ?? null;
}

function parametrosCsv(filtros: FiltrosAnalisis, limite: number): unknown[] {
  const tramo = tramoDe(filtros.dias);
  return [
    ...valores(filtros),
    tramo?.desde ?? null,
    tramo?.hasta ?? null,
    limite,
  ];
}

type ConFechas<T, K extends keyof T> = Omit<T, K> & Record<K, Date | null>;

async function lotesProcesos(
  db: Pool,
  nogs: string[],
): Promise<FilaCsvProceso[]> {
  const { rows } = await db.query<
    ConFechas<FilaCsvProceso, "publicado" | "cierre" | "adjudicacion">
  >(SQL_CSV_PROCESOS, [nogs]);
  return rows.map((fila) => ({
    ...fila,
    publicado: iso(fila.publicado),
    cierre: iso(fila.cierre),
    adjudicacion: iso(fila.adjudicacion),
  }));
}

async function lotesAdjudicaciones(
  db: Pool,
  nogs: string[],
  proveedor: string | null,
): Promise<FilaCsvAdjudicacion[]> {
  const { rows } = await db.query<
    ConFechas<FilaCsvAdjudicacion, "publicado" | "adjudicacion">
  >(SQL_CSV_ADJUDICACIONES, [nogs, proveedor]);
  return rows.map((fila) => ({
    ...fila,
    publicado: iso(fila.publicado),
    adjudicacion: iso(fila.adjudicacion),
  }));
}

/**
 * El CSV de Explorar por partes: primero las dos líneas de arriba y el
 * encabezado, después las filas de `lote` procesos a la vez. Así la web lo
 * manda en streaming sin armar el texto entero en memoria (ver docs/referencia.md). Todos
 * los adjudicados que cumplen los filtros, hasta `limite` procesos (cierre
 * más reciente primero; sin cierre, al final).
 */
export async function* csvAnalisis(
  db: Pool,
  filtros: FiltrosAnalisis,
  por: Exclude<FormatoCsv, "grupo">,
  meta: Pick<MetaCsv, "corte" | "filtros">,
  { limite = MAX_FILAS_CSV, lote = LOTE_CSV } = {},
): AsyncGenerator<string> {
  const { rows } = await db.query<{ total: number; nog: string }>(
    SQL_CSV_ORDEN,
    parametrosCsv(filtros, limite),
  );
  const nogs = rows.map((fila) => fila.nog);
  const completo = {
    ...meta,
    total: rows[0]?.total ?? 0,
    procesos: nogs.length,
  };
  yield por === "adjudicacion"
    ? encabezadoCsv(COLUMNAS_CSV_ADJUDICACION, completo)
    : encabezadoCsv(COLUMNAS_CSV, completo, NOTA_DIAS);
  for (let i = 0; i < nogs.length; i += lote) {
    const parte = nogs.slice(i, i + lote);
    yield por === "adjudicacion"
      ? lineasCsv(
          (await lotesAdjudicaciones(db, parte, filtros.proveedor)).map(
            celdasAdjudicacion,
          ),
        )
      : lineasCsv((await lotesProcesos(db, parte)).map(celdasProceso));
  }
}

export const COLUMNAS_CSV = [
  "Número",
  "Tipo",
  "ocid",
  "Qué se compró",
  "Estado",
  "Unidad",
  "Entidad",
  "Departamento",
  "Modalidad",
  "Código IGSS",
  "Publicado",
  "Cierre de ofertas (deducido)",
  "Adjudicación",
  "NIT del proveedor",
  "Proveedor",
  "Días en evaluación",
  "Ofertas",
  "Oferta más baja (GTQ)",
  "Oferta más alta (GTQ)",
  "Adjudicado (GTQ)",
  "Grupo de compras cercanas (mismo día)",
  "Grupo de compras cercanas (7 días)",
] as const;

export const COLUMNAS_CSV_ADJUDICACION = [
  "Número",
  "Tipo",
  "Publicado",
  "Adjudicación",
  "Entidad",
  "Unidad",
  "Departamento",
  "Modalidad",
  "Código IGSS",
  "Qué se compró",
  "NIT del proveedor",
  "Proveedor",
  "Monto de esta adjudicación (GTQ)",
  "Grupo de compras cercanas (mismo día)",
  "Grupo de compras cercanas (7 días)",
] as const;

/** Universo y aclaraciones de la línea 1 (también en «Cómo se calcula»). */
export const UNIVERSO_CSV_TEXTO =
  "Incluye todos los procesos adjudicados que cumplen los filtros, tengan o no cierre de ofertas deducido.";
export const ACLARACION_PAGO =
  "Adjudicado es el monto publicado en Guatecompras; no confirma que se haya pagado (eso está en SICOIN).";
export const ACLARACION_PDF =
  "Radar no lee documentos PDF (bases, actas, facturas).";
const NOTA_DIAS =
  " Días en evaluación queda vacío cuando no hay cierre deducido.";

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

function tipo(tipoNumero: string | null): string {
  return tipoNumero === "NPG" ? "NPG" : "NOG";
}

function tituloCsv(titulo: string | null): string | null {
  return textoCsv(titulo === null ? null : limpiarTitulo(titulo));
}

export interface MetaCsv {
  corte: string;
  filtros: string;
  /** Procesos que cumplen los filtros. */
  total: number;
  /** Procesos incluidos (menos que total si se cortó). */
  procesos: number;
}

/**
 * UTF-8 con BOM (Excel), separador coma, fin de línea CRLF. Línea 1: fecha
 * de corte, fuente, universo, aclaraciones (y aviso si se cortó). Línea 2: los
 * filtros. Línea 3: el encabezado.
 */
export function encabezadoCsv(
  columnas: readonly string[],
  meta: MetaCsv,
  nota = "",
  /** Qué cuenta el tope: «compras» en el CSV por grupo. */
  unidad: "procesos" | "compras" = "procesos",
): string {
  const cortado =
    meta.total > meta.procesos
      ? ` Se incluyen ${unidad === "compras" ? "las primeras" : "los primeros"} ${meta.procesos.toLocaleString("en-US")} de ${meta.total.toLocaleString("en-US")} ${unidad}: agrega filtros para bajar el resto.`
      : "";
  return `﻿${lineasCsv([
    [
      // «3:20 a. m.» ya termina en punto.
      `# Radar Guatecompras. Datos al ${meta.corte}${meta.corte.endsWith(".") ? "" : "."} Fuente: datos abiertos OCDS de Guatecompras. ${UNIVERSO_CSV_TEXTO}${nota} ${ACLARACION_PAGO} ${ACLARACION_PDF}${cortado}`,
    ],
    [`# Filtros: ${meta.filtros}`],
    columnas,
  ])}`;
}

/** Filas del CSV, cada una terminada en CRLF. */
export function lineasCsv(
  filas: readonly (readonly (string | number | null)[])[],
) {
  return filas.map((f) => `${f.map(celda).join(",")}\r\n`).join("");
}

/**
 * Por proceso. Con varios proveedores vigentes, NIT y nombre van separados
 * por « | », en el mismo orden en las dos columnas.
 */
function celdasProceso(f: FilaCsvProceso): (string | number | null)[] {
  const lista = (valores: (string | null)[]) =>
    valores.length === 0 ? null : valores.map((v) => v ?? "").join(" | ");
  return [
    f.nog,
    tipo(f.tipoNumero),
    f.ocid,
    tituloCsv(f.titulo),
    textoCsv(f.estado),
    textoCsv(f.unidad),
    textoCsv(f.entidad),
    textoCsv(f.departamento),
    textoCsv(f.modalidad),
    f.codigoIgss,
    fechaCsv(f.publicado),
    fechaCsv(f.cierre),
    fechaCsv(f.adjudicacion),
    textoCsv(lista(f.proveedores.map((p) => nitSinPrefijo(p.id)))),
    textoCsv(lista(f.proveedores.map((p) => p.nombre))),
    f.diasEvaluacion,
    f.ofertas,
    f.ofertaMinGtq,
    f.ofertaMaxGtq,
    f.montoGtq,
    f.grupoMismoDia,
    f.grupo7Dias,
  ];
}

/** Por adjudicación: (NOG, proveedor vigente). */
export function celdasAdjudicacion(
  f: FilaCsvAdjudicacion,
): (string | number | null)[] {
  return [
    f.nog,
    tipo(f.tipoNumero),
    fechaCsv(f.publicado),
    fechaCsv(f.adjudicacion),
    textoCsv(f.entidad),
    textoCsv(f.unidad),
    textoCsv(f.departamento),
    textoCsv(f.modalidad),
    f.codigoIgss,
    tituloCsv(f.titulo),
    textoCsv(nitSinPrefijo(f.proveedorId)),
    textoCsv(f.proveedor),
    f.montoGtq,
    f.grupoMismoDia,
    f.grupo7Dias,
  ];
}

/** CSV por proceso entero en memoria (pruebas; la web usa csvAnalisis). */
export function aCsv(
  filas: FilaCsvProceso[],
  meta: Omit<MetaCsv, "procesos">,
): string {
  return (
    encabezadoCsv(
      COLUMNAS_CSV,
      { ...meta, procesos: filas.length },
      NOTA_DIAS,
    ) + lineasCsv(filas.map(celdasProceso))
  );
}
