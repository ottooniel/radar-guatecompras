import type { Pool, QueryResultRow } from "pg";
import { CIERRE_PUBLICADO, SIN_CERRAR } from "./cierre";
import { ocultarEnTitulo } from "./datos-personales";
import { claveProductoSql, descripcionSirveSql } from "./clave-producto";
import { obtenerFicha, type Ficha } from "./consultas";
import {
  MINIMO_PARA_MEDIANA,
  siPocasOfertas,
  type BaseParecidas,
  type Parecidas,
  type Plazo,
  type PocasOfertas,
} from "./estimacion";
import type { OrdenBandeja } from "./parametros";
import {
  DIAS_PUBLICACION_ABIERTA,
  esCompraAbierta,
  esModalidadAbierta,
  MODALIDADES_ABIERTAS,
  MODALIDADES,
  type ValorModalidad,
  publicadaReciente,
  yaCerro,
} from "./modalidades";

export interface OpcionesAbiertas {
  contarModalidades?: boolean;
  /** Basta con que el proceso contenga una de las palabras. */
  q?: string | null;
  /** Sin distinguir mayúsculas ni tildes. Vacío = todo el país. */
  departamentos?: readonly string[];
  /** Palabras o frases ya separadas; si viene, se ignora `q`. */
  palabras?: readonly string[];
  /** Lo mismo para `excluir`. */
  excluidas?: readonly string[];
  /** Rubros (categoria_aprox). Vacío = cualquiera; con rubros, las compras sin rubro quedan fuera. */
  rubros?: readonly string[];
  /** Unidades compradoras (GCUC). Vacío = cualquiera. */
  unidades?: readonly string[];
  /** Subconjunto de MODALIDADES_ABIERTAS. Vacío = todas. */
  modalidades?: readonly string[];
  /** Fuera todo proceso que contenga alguna de estas palabras. */
  excluir?: string | null;
  soloNuevas?: boolean;
  /** Limita las filas a estos NOG (pestaña «Guardadas»). */
  nogs?: readonly string[];
  /**
   * v4.2: junta en una fila las compras casi iguales (misma unidad, mismo día
   * y mismo título salvo los números), desde UMBRAL_CASI_IGUALES.
   */
  agrupar?: boolean;
  /** Solo las compras casi iguales a este NOG («Ver las N»). */
  grupo?: string | null;
  /**
   * v6.2, «relevancia»: primero las que tienen alguna palabra de la búsqueda
   * en el título, luego por fecha. «recientes» (por defecto, como la API):
   * solo por fecha. «cierre»: primero la que cierra antes, al final las que no
   * publican cuándo.
   */
  orden?: OrdenBandeja;
  /**
   * Compara primero con compras del mismo producto (ver PARECIDAS_PRODUCTO).
   * Lo pide la web; sin esto (API y MCP), siempre por unidad y rubro.
   */
  porProducto?: boolean;
  pagina: number;
  limit: number;
  /** Se inyecta para que «nueva» se pueda probar. */
  ahora: Date;
}

export interface CompraAbierta {
  nog: string;
  titulo: string | null;
  entidad: string | null;
  unidad: string | null;
  departamento: string | null;
  modalidad: string | null;
  productos: number;
  fechaPublicacion: string | null;
  nueva: boolean;
  /** Palabras de `q` que el proceso contiene, como las escribió la persona. */
  coincide: string[];
  /**
   * Alguna palabra de la búsqueda está en el título; si no, solo en los
   * productos. Sin búsqueda, `true`.
   */
  enTitulo: boolean;
  plazo: Plazo | null;
  /** `null` si la compra no trae unidad o rubro: no hay con qué comparar. */
  parecidas: Parecidas | null;
  /** Solo con `porProducto` y si llega a los umbrales de estimacion.ts. */
  pocasOfertas: PocasOfertas | null;
  /**
   * Con `agrupar`: cuántas compras casi iguales representa esta fila (ella
   * incluida), desde UMBRAL_CASI_IGUALES; 0 si va sola.
   */
  casiIguales: number;
  /**
   * Hasta cuándo se puede ofertar (CIERRE_PUBLICADO). En un grupo de casi
   * iguales, el primero del grupo.
   */
  cierrePublicado: string | null;
  /** El grupo no cierra todo a la misma hora, o alguna no publica cuándo. */
  cierresDistintos: boolean;
  /** El grupo junta más de una modalidad: `modalidad` es la de una sola. */
  modalidadesDistintas: boolean;
}

export interface PaginaAbiertas {
  porModalidad?: Record<ValorModalidad | "todas", number>;
  /** Todas las abiertas que cumplen la búsqueda, nuevas o no. */
  total: number;
  nuevas: number;
  /** Publicadas en las 24 horas anteriores a la ventana de «nueva». */
  nuevasDiaAnterior: number;
  /** `q` solo trae palabras comunes (de, la, para): no se pueden buscar. */
  consultaVacia: boolean;
  /** Meses cargados (etl_runs ok): el periodo que cubren las parecidas. */
  meses: number;
  /**
   * Filas a paginar: con `agrupar`, cada grupo de casi iguales cuenta una.
   * `null` si la página pedida no trae filas.
   */
  filas: number | null;
  compras: CompraAbierta[];
}

/** Desde cuántas compras casi iguales se juntan en una fila (v4.2). */
export const UMBRAL_CASI_IGUALES = 3;

/**
 * Número que no es una medida: «3 ml», «10ml», «5,000 mcg» se quedan en la
 * clave (jeringa de 3 ml ≠ jeringa de 10 ml); «61823/2026» y «S-019» se van.
 */
const NUMERO_SIN_MEDIDA = String.raw`'[0-9]+(?:[.,][0-9]+)?(?![0-9.,]|\s*(?:ml|mg|mcg|kg|g|l|lt|mm|cm|m|ui|cc|%)(?![a-z]))'`;

/**
 * Clave de «casi iguales»: unidad, día de publicación en Guatemala y título
 * sin números ni signos («61823/2026 NEFROLOGIA…» = «61822/2026 NEFROLOGIA…»),
 * salvo los números con medida (NUMERO_SIN_MEDIDA). Sin unidad, título o
 * fecha, la compra va sola (su NOG).
 */
export const CLAVE_CASI_IGUALES = `
  CASE
    WHEN a.unit_gcuc IS NULL OR a.title IS NULL OR a.date_published IS NULL
      THEN a.nog::text
    ELSE concat_ws(
      '|',
      a.unit_gcuc,
      ((a.date_published AT TIME ZONE 'America/Guatemala')::date)::text,
      trim(regexp_replace(
        regexp_replace(lower(unaccent(a.title)), ${NUMERO_SIN_MEDIDA}, ' ', 'g'),
        '[^a-z0-9]+', ' ', 'g'
      ))
    )
  END`;

/**
 * Compra abierta: vigente, NOG (nunca NPG), de modalidad con plazo de ofertas,
 * con su cierre publicado (cierre.ts) por delante; si no lo publica, publicada
 * en los últimos DIAS_PUBLICACION_ABIERTA días. Nueva: publicada desde las 7:00 a. m. de
 * Guatemala del día anterior a `ahora`, la misma ventana del correo diario.
 *
 * $1 palabras, $2 palabras excluidas, $3 departamentos, $4 NOG, $5 modalidades,
 * $6 ahora, $7 rubros, $8 unidades. `periodo` es lo único que cambia entre la
 * bandeja y la vista previa de una alerta.
 */
export const baseDeCompras = (periodo: string) => `
WITH palabras AS MATERIALIZED (
  SELECT p.palabra, p.orden, plainto_tsquery('spanish', unaccent(p.palabra)) AS ts
  FROM unnest($1::text[]) WITH ORDINALITY AS p(palabra, orden)
),
excluidas AS MATERIALIZED (
  SELECT plainto_tsquery('spanish', unaccent(p)) AS ts
  FROM unnest($2::text[]) AS p
),
ventana AS MATERIALIZED (
  SELECT
    ((($6::timestamptz AT TIME ZONE 'America/Guatemala')::date - 1)
      + time '07:00') AT TIME ZONE 'America/Guatemala' AS inicio
),
abiertas AS (
  SELECT
    t.*,
    ${CIERRE_PUBLICADO} AS cierre_publicado,
    coalesce(
      t.date_published >= v.inicio AND t.date_published <= $6::timestamptz,
      false
    ) AS nueva,
    coalesce(
      t.date_published >= v.inicio - interval '1 day'
        AND t.date_published < v.inicio,
      false
    ) AS dia_anterior
  FROM tenders AS t
  CROSS JOIN ventana AS v
  WHERE ${periodo}
    AND t.tipo_numero = 'NOG'
    AND t.method_detail ILIKE ANY ($5::text[])
    AND (
      cardinality($1::text[]) = 0
      OR EXISTS (SELECT 1 FROM palabras AS p WHERE t.search @@ p.ts)
    )
    AND NOT EXISTS (SELECT 1 FROM excluidas AS e WHERE t.search @@ e.ts)
    AND (
      cardinality($3::text[]) = 0
      OR upper(unaccent(t.department)) IN (
        SELECT upper(unaccent(d)) FROM unnest($3::text[]) AS d
      )
    )
    AND ($4::bigint[] IS NULL OR t.nog = ANY ($4::bigint[]))
    AND (cardinality($7::text[]) = 0 OR t.categoria_aprox = ANY ($7::text[]))
    AND (cardinality($8::text[]) = 0 OR t.unit_gcuc = ANY ($8::text[]))
)
`;

const BASE = baseDeCompras(`t.status_detail = 'Vigente'
    AND ${SIN_CERRAR}
    AND (
      ${CIERRE_PUBLICADO} IS NOT NULL
      OR t.date_published
        >= $6::timestamptz - interval '${DIAS_PUBLICACION_ABIERTA} days'
    )`);

/** Meses con carga correcta: el periodo que cubren las parecidas. */
export const MESES_CARGADOS = `(SELECT count(DISTINCT month)::int FROM etl_runs WHERE status = 'ok')`;

const SQL_MODALIDADES = `
${BASE}
SELECT count(*)::int AS todas,
  ${MODALIDADES.map((m, i) => `count(*) FILTER (WHERE method_detail ILIKE ($5::text[])[${i + 1}])::int AS "${m.valor}"`).join(", ")}
FROM abiertas
WHERE NOT $9::boolean OR nueva
`;

const SQL_CONTEOS = `
${BASE}
SELECT
  count(*)::int AS total,
  count(*) FILTER (WHERE nueva)::int AS nuevas,
  count(*) FILTER (WHERE dia_anterior)::int AS dia_anterior,
  cardinality($1::text[]) > 0
    AND NOT EXISTS (SELECT 1 FROM palabras WHERE numnode(ts) > 0) AS vacia,
  ${MESES_CARGADOS} AS meses
FROM abiertas
`;

/**
 * Compras con adjudicación vigente que cumplen `condicion` (`o` = tenders).
 * Quien la usa quita la propia. Una fila por compra; monto = suma adjudicada,
 * sin las adjudicaciones canceladas («Inhabilitado»). Única definición: la
 * usan la bandeja y el detalle.
 */
const parecidasSql = (condicion: string, join = "") => `
  SELECT
    o.nog,
    sum(a.amount_gtq) AS monto,
    min(a.award_date) AS adjudicada,
    array_agg(DISTINCT a.supplier_name)
      FILTER (WHERE a.supplier_name IS NOT NULL) AS proveedores
  FROM tenders AS o
  JOIN awards AS a ON a.nog = o.nog${join}
  WHERE ${condicion}
    AND a.status_detail IS DISTINCT FROM 'Inhabilitado'
  GROUP BY o.nog
  HAVING sum(a.amount_gtq) IS NOT NULL
`;

/** De la unidad y el rubro (categoria_aprox) de `t`. */
const PARECIDAS = parecidasSql(`o.unit_gcuc = t.unit_gcuc
    AND o.categoria_aprox = t.categoria_aprox`);

/** `i` es el único producto de su compra: con varios, el monto es de todos. */
const PRODUCTO_UNICO = `NOT EXISTS (
      SELECT 1 FROM items AS otro WHERE otro.nog = i.nog AND otro.id <> i.id
    )`;

/**
 * De todo el país, con un solo producto, la misma descripción normalizada
 * (`t.clave`, de PRODUCTO_DE) y la misma modalidad que `t`.
 */
const PARECIDAS_PRODUCTO = parecidasSql(
  `${claveProductoSql("i.description")} = t.clave
    AND o.method_detail = t.method_detail
    AND ${PRODUCTO_UNICO}`,
  "\n  JOIN items AS i ON i.nog = o.nog",
);

/** La clave de la compra `t`; sin filas si trae varios productos o no sirve. */
const PRODUCTO_DE = `
  SELECT ${claveProductoSql("i.description")} AS clave
  FROM items AS i
  WHERE i.nog = t.nog
    AND ${descripcionSirveSql("i.description")}
    AND ${PRODUCTO_UNICO}
`;

/**
 * Cuántas compras terminadas con la misma clave y modalidad que `t` hubo, y
 * cuántas con una oferta o ninguna. Aparte de PARECIDAS_PRODUCTO porque los
 * desiertos no tienen adjudicación. 0 ofertas en una adjudicada no es un dato:
 * no se publicó. La propia no cuenta: solo se pide para abiertas, que están
 * en «Vigente».
 */
const OFERTAS_DE_TERMINADAS = `
  SELECT
    count(*)::int AS terminadas,
    (count(*) FILTER (
      WHERE o.status_detail = 'Desierto' OR o.n_ofertas <= 1
    ))::int AS con_una_o_ninguna
  FROM items AS i
  JOIN tenders AS o ON o.nog = i.nog
  WHERE ${claveProductoSql("i.description")} = t.clave
    AND o.method_detail = t.method_detail
    AND (
      o.status_detail = 'Desierto'
      OR (o.status_detail = 'No adjudicado' AND o.n_ofertas IS NOT NULL)
      OR (o.status_detail = 'Adjudicado' AND o.n_ofertas > 0)
    )
    AND ${PRODUCTO_UNICO}
`;

/** Plazo habitual (publicación → cierre) de la unidad y modalidad de `t`. */
export const JOIN_PLAZO = `
LEFT JOIN plazos_habituales AS ph
  ON ph.unit_gcuc = t.unit_gcuc
  AND ph.method_detail = t.method_detail
  AND ph.metrica = 'abierta'
`;

/** La palabra está en el título, no solo en los productos (`a` = tenders). */
export const EN_TITULO = `(
  cardinality($1::text[]) = 0
  OR EXISTS (
    SELECT 1 FROM palabras AS p
    WHERE to_tsvector('spanish', unaccent(coalesce(a.title, ''))) @@ p.ts
  )
)`;

/** La fila representa a un grupo de casi iguales. */
const ES_GRUPO = `$12::boolean AND $13::bigint IS NULL
      AND g.grupo_n >= ${UMBRAL_CASI_IGUALES}`;

/** $14: el orden de la bandeja. `f` es la fila con sus columnas. */
const ordenDe = (f: string) => `
      CASE WHEN $14::text = 'relevancia' THEN ${f}.en_titulo END DESC NULLS LAST,
      CASE WHEN $14::text = 'cierre' THEN ${f}.cierre_publicado END ASC NULLS LAST,
      ${f}.date_published DESC NULLS LAST,
      ${f}.nog DESC`;

/** Mediana, percentiles y extremos de `m.monto`. */
const RESUMEN_MONTOS = `
    count(*)::int AS n,
    round(percentile_cont(0.5) WITHIN GROUP (ORDER BY m.monto)::numeric, 2)::text AS mediana,
    round(percentile_cont(0.25) WITHIN GROUP (ORDER BY m.monto)::numeric, 2)::text AS p25,
    round(percentile_cont(0.75) WITHIN GROUP (ORDER BY m.monto)::numeric, 2)::text AS p75,
    min(m.monto)::text AS minimo,
    max(m.monto)::text AS maximo`;

/**
 * Resumen por producto de las filas de `pagina`, solo donde alcanza
 * MINIMO_PARA_MEDIANA. Sin `porProducto` queda vacío y no lee items.
 */
const resumenProducto = (porProducto: boolean) =>
  porProducto
    ? `producto AS MATERIALIZED (
  SELECT t.nog, t.method_detail, u.clave
  FROM pagina AS t
  CROSS JOIN LATERAL (${PRODUCTO_DE}) AS u
),
montos_producto AS MATERIALIZED (
  SELECT t.clave, t.method_detail, m.nog, m.monto
  FROM (SELECT DISTINCT clave, method_detail FROM producto) AS t
  CROSS JOIN LATERAL (${PARECIDAS_PRODUCTO}) AS m
),
resumen_producto AS MATERIALIZED (
  SELECT p.nog, ${RESUMEN_MONTOS}
  FROM producto AS p
  JOIN montos_producto AS m
    ON m.clave = p.clave
    AND m.method_detail = p.method_detail
    AND m.nog <> p.nog
  GROUP BY p.nog
  HAVING count(*) >= ${MINIMO_PARA_MEDIANA}
),
ofertas_producto AS MATERIALIZED (
  SELECT t.clave, t.method_detail, o.terminadas, o.con_una_o_ninguna
  FROM (SELECT DISTINCT clave, method_detail FROM producto) AS t
  CROSS JOIN LATERAL (${OFERTAS_DE_TERMINADAS}) AS o
),
pocas_ofertas AS (
  SELECT p.nog, o.terminadas, o.con_una_o_ninguna
  FROM producto AS p
  JOIN ofertas_producto AS o USING (clave, method_detail)
),`
    : `pocas_ofertas AS (
  SELECT NULL::bigint AS nog, NULL::int AS terminadas,
    NULL::int AS con_una_o_ninguna
  WHERE false
),
resumen_producto AS (
  SELECT NULL::bigint AS nog, NULL::int AS n, NULL::text AS mediana,
    NULL::text AS p25, NULL::text AS p75, NULL::text AS minimo,
    NULL::text AS maximo
  WHERE false
),`;

/**
 * $1 a $8 de baseDeCompras; $9 solo nuevas, $10 límite, $11 desplazamiento,
 * $12 agrupar, $13 grupo, $14 orden. La ventana de casi iguales ordena columnas angostas
 * (tenders trae el embedding); el resto se lee solo para la página.
 */
export const sqlAbiertas = (porProducto: boolean) => `
${BASE},
filtradas AS (
  SELECT
    a.nog,
    a.date_published,
    a.nueva,
    a.cierre_publicado,
    a.method_detail,
    ${EN_TITULO} AS en_titulo,
    ${CLAVE_CASI_IGUALES} AS clave
  FROM abiertas AS a
  WHERE $9::boolean IS NOT TRUE OR a.nueva
),
agrupadas AS (
  SELECT
    f.*,
    count(*) OVER (PARTITION BY f.clave)::int AS grupo_n,
    row_number() OVER (
      PARTITION BY f.clave ORDER BY f.date_published DESC NULLS LAST, f.nog DESC
    ) AS grupo_i,
    min(f.cierre_publicado) OVER (PARTITION BY f.clave) AS grupo_cierre,
    max(f.cierre_publicado) OVER (PARTITION BY f.clave) AS grupo_ultimo,
    count(f.cierre_publicado) OVER (PARTITION BY f.clave) AS grupo_con_cierre,
    min(f.method_detail) OVER (PARTITION BY f.clave)
      <> max(f.method_detail) OVER (PARTITION BY f.clave) AS grupo_mixto
  FROM filtradas AS f
),
visibles AS (
  SELECT
    g.nog, g.date_published, g.nueva, g.en_titulo,
    CASE WHEN ${ES_GRUPO} THEN g.grupo_n ELSE 0 END AS casi_iguales,
    CASE WHEN ${ES_GRUPO} THEN g.grupo_cierre ELSE g.cierre_publicado END
      AS cierre_publicado,
    ${ES_GRUPO} AND (
      g.grupo_cierre IS DISTINCT FROM g.grupo_ultimo
      OR g.grupo_con_cierre NOT IN (0, g.grupo_n)
    ) AS cierres_distintos,
    ${ES_GRUPO} AND g.grupo_mixto AS modalidades_distintas
  FROM agrupadas AS g
  WHERE CASE
    WHEN $13::bigint IS NOT NULL
      -- De tenders y no de la lista: «Ver los N» sigue sirviendo cuando la
      -- compra del enlace ya cerró y las demás no.
      THEN g.clave = (
        SELECT ${CLAVE_CASI_IGUALES} FROM tenders AS a WHERE a.nog = $13::bigint
      )
    WHEN $12::boolean
      THEN g.grupo_n < ${UMBRAL_CASI_IGUALES} OR g.grupo_i = 1
    ELSE true
  END
),
-- Con «Cierran pronto» casi toda la página es de las mismas unidades del IGSS:
-- las parecidas de cada par de unidad y rubro se leen una sola vez.
pagina AS (
  SELECT
    d.*, v.nueva, v.en_titulo, v.casi_iguales, v.cierre_publicado,
    v.cierres_distintos, v.modalidades_distintas
  FROM (
    SELECT *
    FROM visibles AS o
    ORDER BY ${ordenDe("o")}
    LIMIT $10::int
    OFFSET $11::int
  ) AS v
  JOIN tenders AS d ON d.nog = v.nog
),
${resumenProducto(porProducto)}
montos AS MATERIALIZED (
  SELECT t.unit_gcuc, t.categoria_aprox, m.nog, m.monto
  FROM (
    SELECT DISTINCT unit_gcuc, categoria_aprox FROM pagina
    WHERE nog NOT IN (SELECT nog FROM resumen_producto)
  ) AS t
  CROSS JOIN LATERAL (${PARECIDAS}) AS m
),
-- \`propia\`: la compra ya tiene adjudicaciones y hay que quitarla de su cifra.
comparadas AS (
  SELECT p.nog, p.unit_gcuc, p.categoria_aprox, m.nog AS propia
  FROM pagina AS p
  LEFT JOIN montos AS m ON m.nog = p.nog
),
resumen AS (
  SELECT
    c.unit_gcuc,
    c.categoria_aprox,
    c.propia,${RESUMEN_MONTOS}
  FROM (
    SELECT DISTINCT unit_gcuc, categoria_aprox, propia FROM comparadas
  ) AS c
  JOIN montos AS m
    ON m.unit_gcuc = c.unit_gcuc
    AND m.categoria_aprox = c.categoria_aprox
    AND m.nog IS DISTINCT FROM c.propia
  GROUP BY c.unit_gcuc, c.categoria_aprox, c.propia
)
SELECT
  t.nog::text AS nog,
  t.title,
  t.buyer_name,
  t.unit_name,
  t.department,
  t.method_detail,
  t.date_published,
  t.nueva,
  t.en_titulo,
  (SELECT count(*)::int FROM items AS i WHERE i.nog = t.nog) AS productos,
  ARRAY(
    SELECT p.palabra FROM palabras AS p
    WHERE t.search @@ p.ts
    ORDER BY p.orden
  ) AS coincide,
  ph.n AS plazo_n,
  ph.mediana::float8 AS plazo_mediana,
  ph.p25::float8 AS plazo_p25,
  ph.p75::float8 AS plazo_p75,
  ph.minimo AS plazo_minimo,
  ph.maximo AS plazo_maximo,
  prod.nog IS NOT NULL AS por_producto,
  prod.nog IS NOT NULL
    OR (t.unit_gcuc IS NOT NULL AND t.categoria_aprox IS NOT NULL) AS comparable,
  -- Las cifras de prod nunca son null a medias: no se mezclan las dos bases.
  coalesce(prod.n, par.n, 0) AS par_n,
  coalesce(prod.mediana, par.mediana) AS par_mediana,
  coalesce(prod.p25, par.p25) AS par_p25,
  coalesce(prod.p75, par.p75) AS par_p75,
  coalesce(prod.minimo, par.minimo) AS par_minimo,
  coalesce(prod.maximo, par.maximo) AS par_maximo,
  po.terminadas,
  po.con_una_o_ninguna,
  t.casi_iguales,
  t.cierre_publicado,
  t.cierres_distintos,
  t.modalidades_distintas,
  (SELECT count(*)::int FROM visibles) AS filas
FROM pagina AS t
${JOIN_PLAZO}JOIN comparadas AS c ON c.nog = t.nog
LEFT JOIN resumen AS par
  ON par.unit_gcuc = c.unit_gcuc
  AND par.categoria_aprox = c.categoria_aprox
  AND par.propia IS NOT DISTINCT FROM c.propia
LEFT JOIN resumen_producto AS prod ON prod.nog = t.nog
LEFT JOIN pocas_ofertas AS po ON po.nog = t.nog
ORDER BY ${ordenDe("t")}
`;

/** Los parámetros $1 a $8 de baseDeCompras. */
export function parametrosDeBase(
  opciones: Omit<OpcionesAbiertas, "pagina" | "limit" | "soloNuevas">,
): unknown[] {
  return [
    opciones.palabras ?? separarPalabras(opciones.q),
    opciones.excluidas ?? separarPalabras(opciones.excluir),
    [...(opciones.departamentos ?? [])],
    opciones.nogs === undefined ? null : [...opciones.nogs],
    opciones.modalidades?.length
      ? [...opciones.modalidades]
      : [...MODALIDADES_ABIERTAS],
    opciones.ahora.toISOString(),
    [...(opciones.rubros ?? [])],
    [...(opciones.unidades ?? [])],
  ];
}

export async function buscarAbiertas(
  db: Pool,
  opciones: OpcionesAbiertas,
): Promise<PaginaAbiertas> {
  const filtro = parametrosDeBase(opciones);
  const [filas, conteos, modalidades] = await Promise.all([
    db.query<FilaAbierta>(sqlAbiertas(opciones.porProducto === true), [
      ...filtro,
      opciones.soloNuevas === true,
      opciones.limit,
      (opciones.pagina - 1) * opciones.limit,
      opciones.agrupar === true,
      opciones.grupo ?? null,
      opciones.orden ?? "recientes",
    ]),
    db.query<{
      total: number;
      nuevas: number;
      dia_anterior: number;
      vacia: boolean;
      meses: number;
    }>(SQL_CONTEOS, filtro),
    opciones.contarModalidades
      ? db.query<NonNullable<PaginaAbiertas["porModalidad"]>>(SQL_MODALIDADES, [
          ...parametrosDeBase({
            ...opciones,
            modalidades: MODALIDADES.map((m) => m.patron),
          }),
          opciones.soloNuevas === true,
        ])
      : null,
  ]);
  const conteo = conteos.rows[0];
  if (conteo === undefined) {
    throw new Error("No se pudieron contar las compras abiertas");
  }
  return {
    ...(modalidades && { porModalidad: modalidades.rows[0]! }),
    total: conteo.total,
    nuevas: conteo.nuevas,
    nuevasDiaAnterior: conteo.dia_anterior,
    consultaVacia: conteo.vacia,
    meses: conteo.meses,
    filas: filas.rows[0]?.filas ?? null,
    compras: filas.rows.map(mapear),
  };
}

/** «Hoy hay N compras abiertas» de Inicio: el total de la bandeja sin filtros. */
export async function contarAbiertas(db: Pool, ahora: Date): Promise<number> {
  return (await buscarAbiertas(db, { pagina: 1, limit: 0, ahora })).total;
}

/** Separa por espacios y comas, sin repetir. */
export function separarPalabras(texto: string | null | undefined): string[] {
  const vistas = new Map<string, string>();
  for (const palabra of (texto ?? "").split(/[\s,]+/u)) {
    const clave = palabra.toLocaleLowerCase("es-GT");
    if (clave !== "" && !vistas.has(clave)) {
      vistas.set(clave, palabra);
    }
  }
  return [...vistas.values()];
}

function mapear(fila: FilaAbierta): CompraAbierta {
  return {
    nog: fila.nog,
    titulo: ocultarEnTitulo(fila.title),
    entidad: fila.buyer_name,
    unidad: fila.unit_name,
    departamento: fila.department,
    modalidad: fila.method_detail,
    productos: fila.productos,
    fechaPublicacion: fila.date_published?.toISOString() ?? null,
    nueva: fila.nueva,
    coincide: fila.coincide,
    enTitulo: fila.en_titulo,
    plazo:
      fila.plazo_n === null
        ? null
        : {
            n: fila.plazo_n,
            mediana: fila.plazo_mediana,
            p25: fila.plazo_p25,
            p75: fila.plazo_p75,
            minimo: fila.plazo_minimo,
            maximo: fila.plazo_maximo,
          },
    parecidas: fila.comparable
      ? {
          base: fila.por_producto ? "producto" : "unidad_rubro",
          n: fila.par_n,
          mediana: fila.par_mediana,
          p25: fila.par_p25,
          p75: fila.par_p75,
          minimo: fila.par_minimo,
          maximo: fila.par_maximo,
        }
      : null,
    pocasOfertas: pocasOfertasDe(fila),
    casiIguales: fila.casi_iguales,
    cierrePublicado: fila.cierre_publicado?.toISOString() ?? null,
    cierresDistintos: fila.cierres_distintos,
    modalidadesDistintas: fila.modalidades_distintas,
  };
}

/** Las dos columnas son null a la vez (LEFT JOIN). */
interface FilaPocasOfertas {
  terminadas: number | null;
  con_una_o_ninguna: number | null;
}

function pocasOfertasDe(fila: FilaPocasOfertas): PocasOfertas | null {
  return siPocasOfertas({
    terminadas: fila.terminadas ?? 0,
    conUnaONinguna: fila.con_una_o_ninguna ?? 0,
  });
}

interface FilaAbierta extends QueryResultRow, FilaPocasOfertas {
  nog: string;
  title: string | null;
  buyer_name: string | null;
  unit_name: string | null;
  department: string | null;
  method_detail: string | null;
  date_published: Date | null;
  nueva: boolean;
  en_titulo: boolean;
  productos: number;
  coincide: string[];
  /** Las columnas de plazo son null a la vez (LEFT JOIN). */
  plazo_n: number | null;
  plazo_mediana: number;
  plazo_p25: number;
  plazo_p75: number;
  plazo_minimo: number;
  plazo_maximo: number;
  por_producto: boolean;
  comparable: boolean;
  par_n: number;
  par_mediana: string | null;
  par_p25: string | null;
  par_p75: string | null;
  par_minimo: string | null;
  par_maximo: string | null;
  casi_iguales: number;
  cierre_publicado: Date | null;
  cierres_distintos: boolean;
  modalidades_distintas: boolean;
  filas: number;
}

/**
 * Una cifra de las parecidas (montos, ofertas o días en evaluación). `n`
 * cuenta las compras que publican el dato. Con MINIMO_PARA_MEDIANA o más hay
 * mediana y percentiles; con menos, `observados` trae los valores de menor a
 * mayor.
 */
export interface Cifra<T> {
  n: number;
  mediana: T | null;
  p25: T | null;
  p75: T | null;
  minimo: T | null;
  maximo: T | null;
  observados: T[];
}

export interface CompraParecida {
  nog: string;
  titulo: string | null;
  /** Primera adjudicación vigente. */
  adjudicada: string | null;
  proveedores: string[];
  diasEvaluacion: number | null;
  ofertas: number | null;
  /** Suma adjudicada exacta, con centavos. */
  montoGtq: string;
  /** Solo con base «producto»: el monto cambia con la cantidad. */
  entidad?: string | null;
  cantidad?: string | null;
  unidadMedida?: string | null;
}

export interface ResumenParecidas {
  /** Con qué se comparó: cifras, gráficas y lista usan siempre la misma. */
  base: BaseParecidas;
  n: number;
  /** Montos en quetzales, como texto para no perder centavos. */
  montos: Cifra<string>;
  ofertas: Cifra<number>;
  diasEvaluacion: Cifra<number>;
  /** Hasta MAX_PARECIDAS, la adjudicada más reciente primero. */
  lista: CompraParecida[];
  /**
   * Para las gráficas del detalle (no van en la API ni en el MCP): las
   * MAX_PUNTOS más recientes, en el orden de `lista` (la posición dice cuáles
   * son las más recientes). `null` donde la compra no publica el dato.
   */
  valores: {
    monto: number[];
    ofertas: (number | null)[];
    dias: (number | null)[];
  };
  /** Cuántas parecidas recibieron cada número de ofertas, sobre todas. */
  conteoOfertas: { ofertas: number; compras: number }[];
  /**
   * Con base «producto»: cuántas parecidas publican cada unidad de medida,
   * sobre todas y no solo la lista. Vacío por unidad y rubro.
   */
  medidas: { medida: string; compras: number }[];
}

export interface DetalleOportunidad {
  ficha: Ficha;
  /** Se puede ofertar: lo mismo que pide la bandeja. */
  abierta: boolean;
  /** Vigente en los datos cargados, pero su cierre publicado ya pasó. */
  cerrada: boolean;
  /** NOG de modalidad abierta, vigente, publicado hace más de DIAS_PUBLICACION_ABIERTA días y sin cierre publicado. */
  vigenteVieja: boolean;
  plazo: Plazo | null;
  meses: number;
  /** `null` si la compra no trae unidad o rubro: no hay con qué comparar. */
  parecidas: ResumenParecidas | null;
  /** Solo en una compra abierta, con `porProducto` y sobre los umbrales. */
  pocasOfertas: PocasOfertas | null;
}

export const MAX_PARECIDAS = 10;

/** Tope de puntos por gráfica: un grupo llega a 15,651 compras. */
export const MAX_PUNTOS = 150;

/** Resumen de la columna `col` de `par`; `valor` la convierte para el JSON. */
function cifra(col: string, valor: (expr: string) => string): string {
  const percentil = (p: number) =>
    valor(`percentile_cont(${p}) WITHIN GROUP (ORDER BY ${col})`);
  return `(
    SELECT json_build_object(
      'n', count(${col}),
      'mediana', ${percentil(0.5)},
      'p25', ${percentil(0.25)},
      'p75', ${percentil(0.75)},
      'minimo', ${valor(`min(${col})`)},
      'maximo', ${valor(`max(${col})`)},
      'observados', CASE WHEN count(${col}) < ${MINIMO_PARA_MEDIANA}
        THEN coalesce(
          array_agg(${valor(col)} ORDER BY ${col}) FILTER (WHERE ${col} IS NOT NULL),
          '{}'
        )
        ELSE '{}'
      END
    )
    FROM par
  )`;
}

const monto = (expr: string) => `round((${expr})::numeric, 2)::text`;
const numero = (expr: string) => `(${expr})::float8`;

/**
 * Las parecidas del detalle (`elegidas`) y con qué base: por producto si hay
 * MINIMO_PARA_MEDIANA o más; si no, por unidad y rubro. Nunca las dos.
 */
const elegidas = (porProducto: boolean) =>
  porProducto
    ? `por_producto AS MATERIALIZED (
  SELECT m.*
  FROM (
    SELECT t.nog AS propia, t.method_detail, u.clave
    FROM t CROSS JOIN LATERAL (${PRODUCTO_DE}) AS u
  ) AS t
  CROSS JOIN LATERAL (${PARECIDAS_PRODUCTO}) AS m
  WHERE m.nog <> t.propia
),
base AS MATERIALIZED (
  SELECT count(*) >= ${MINIMO_PARA_MEDIANA} AS producto FROM por_producto
),
elegidas AS (
  SELECT * FROM por_producto WHERE (SELECT producto FROM base)
  UNION ALL
  SELECT m.*
  FROM t
  CROSS JOIN LATERAL (${PARECIDAS}) AS m
  WHERE m.nog <> t.nog AND NOT (SELECT producto FROM base)
),`
    : `base AS (SELECT false AS producto),
elegidas AS (
  SELECT m.*
  FROM t
  CROSS JOIN LATERAL (${PARECIDAS}) AS m
  WHERE m.nog <> t.nog
),`;

export const sqlDetalle = (porProducto: boolean) => `
WITH t AS (
  SELECT * FROM tenders WHERE nog = $1::bigint
),
${elegidas(porProducto)}
par AS (
  -- 0 ofertas en una compra adjudicada no es un dato: es que no se publicó.
  SELECT m.*, o.title, o.buyer_name, o.dias_evaluacion,
    nullif(o.n_ofertas, 0) AS n_ofertas
  FROM elegidas AS m
  JOIN tenders AS o ON o.nog = m.nog
)
SELECT
  (SELECT producto FROM base) AS por_producto,
  (SELECT producto FROM base)
    OR (t.unit_gcuc IS NOT NULL AND t.categoria_aprox IS NOT NULL) AS comparable,
  ${MESES_CARGADOS} AS meses,
  ph.n AS plazo_n,
  ph.mediana::float8 AS plazo_mediana,
  ph.p25::float8 AS plazo_p25,
  ph.p75::float8 AS plazo_p75,
  ph.minimo AS plazo_minimo,
  ph.maximo AS plazo_maximo,
  (SELECT count(*)::int FROM par) AS n,
  ${cifra("monto", monto)} AS montos,
  ${cifra("n_ofertas", numero)} AS ofertas,
  ${cifra("dias_evaluacion", numero)} AS dias,
  coalesce((
    SELECT json_agg(r)
    FROM (
      SELECT
        nog::text AS nog,
        title AS titulo,
        adjudicada,
        coalesce(proveedores, '{}') AS proveedores,
        dias_evaluacion AS "diasEvaluacion",
        n_ofertas AS ofertas,
        monto::text AS "montoGtq"${
          porProducto
            ? `,
        buyer_name AS entidad,
        (SELECT i.quantity::text FROM items AS i WHERE i.nog = par.nog LIMIT 1) AS cantidad,
        (SELECT i.unit_name FROM items AS i WHERE i.nog = par.nog LIMIT 1) AS "unidadMedida"`
            : ""
        }
      FROM par
      ORDER BY adjudicada DESC NULLS LAST, nog DESC
      LIMIT ${MAX_PARECIDAS}
    ) AS r
  ), '[]'::json) AS lista,
  (
    SELECT json_build_object(
      'monto', coalesce(array_agg(monto::float8 ORDER BY adjudicada DESC NULLS LAST, nog DESC), '{}'),
      'ofertas', coalesce(array_agg(n_ofertas ORDER BY adjudicada DESC NULLS LAST, nog DESC), '{}'),
      'dias', coalesce(array_agg(dias_evaluacion ORDER BY adjudicada DESC NULLS LAST, nog DESC), '{}')
    )
    FROM (
      SELECT * FROM par
      ORDER BY adjudicada DESC NULLS LAST, nog DESC
      LIMIT ${MAX_PUNTOS}
    ) AS r
  ) AS valores,
  coalesce((
    SELECT json_agg(json_build_object('ofertas', n_ofertas, 'compras', compras) ORDER BY n_ofertas)
    FROM (
      SELECT n_ofertas, count(*)::int AS compras
      FROM par
      WHERE n_ofertas IS NOT NULL
      GROUP BY n_ofertas
    ) AS c
  ), '[]'::json) AS conteo_ofertas,
  ${
    porProducto
      ? `coalesce((
    SELECT json_agg(json_build_object('medida', medida, 'compras', compras) ORDER BY compras DESC, medida)
    FROM (
      SELECT i.unit_name AS medida, count(*)::int AS compras
      FROM par
      JOIN items AS i ON i.nog = par.nog
      WHERE (SELECT producto FROM base) AND i.unit_name IS NOT NULL
      GROUP BY i.unit_name
    ) AS c
  ), '[]'::json)`
      : "'[]'::json"
  } AS medidas,
  ${porProducto ? "po.terminadas, po.con_una_o_ninguna" : "NULL::int AS terminadas, NULL::int AS con_una_o_ninguna"}
FROM t
${JOIN_PLAZO}${
  porProducto
    ? `LEFT JOIN LATERAL (
  SELECT o.*
  FROM (
    SELECT t.method_detail, u.clave FROM (${PRODUCTO_DE}) AS u
  ) AS t
  CROSS JOIN LATERAL (${OFERTAS_DE_TERMINADAS}) AS o
) AS po ON true
`
    : ""
}`;

/**
 * Detalle de una compra para decidir si se oferta: la ficha (con el cierre por
 * estado), el plazo habitual y las compras parecidas. `null` si el NOG no
 * existe. Una compra que no es oportunidad se devuelve igual, con
 * `abierta: false`.
 */
export async function obtenerDetalleOportunidad(
  db: Pool,
  nog: string,
  opciones: { ahora: Date } & Pick<OpcionesAbiertas, "porProducto">,
): Promise<DetalleOportunidad | null> {
  const [ficha, extra] = await Promise.all([
    obtenerFicha(db, nog),
    db.query<FilaDetalle>(sqlDetalle(opciones.porProducto === true), [nog]),
  ]);
  const fila = extra.rows[0];
  if (ficha === null || fila === undefined) {
    return null;
  }
  const vigente = ficha.estado === "Vigente";
  const abierta = esCompraAbierta(ficha, opciones.ahora);
  const reciente = publicadaReciente(ficha.fechaPublicacion, opciones.ahora);
  return {
    ficha,
    abierta,
    cerrada: yaCerro(ficha.cierrePublicado, opciones.ahora),
    // Solo un NOG de modalidad abierta puede haber recibido ofertas.
    vigenteVieja:
      vigente &&
      ficha.tipoNumero === "NOG" &&
      esModalidadAbierta(ficha.modalidad) &&
      ficha.fechaPublicacion !== null &&
      ficha.cierrePublicado === null &&
      !reciente,
    plazo:
      fila.plazo_n === null
        ? null
        : {
            n: fila.plazo_n,
            mediana: fila.plazo_mediana,
            p25: fila.plazo_p25,
            p75: fila.plazo_p75,
            minimo: fila.plazo_minimo,
            maximo: fila.plazo_maximo,
          },
    meses: fila.meses,
    parecidas: fila.comparable
      ? {
          base: fila.por_producto ? "producto" : "unidad_rubro",
          n: fila.n,
          montos: fila.montos,
          ofertas: fila.ofertas,
          diasEvaluacion: fila.dias,
          lista: fila.lista.map((compra) => ({
            ...compra,
            adjudicada:
              compra.adjudicada === null
                ? null
                : new Date(compra.adjudicada).toISOString(),
          })),
          valores: fila.valores,
          conteoOfertas: fila.conteo_ofertas,
          medidas: fila.medidas,
        }
      : null,
    pocasOfertas: abierta ? pocasOfertasDe(fila) : null,
  };
}

interface FilaDetalle extends QueryResultRow, FilaPocasOfertas {
  por_producto: boolean;
  comparable: boolean;
  meses: number;
  plazo_n: number | null;
  plazo_mediana: number;
  plazo_p25: number;
  plazo_p75: number;
  plazo_minimo: number;
  plazo_maximo: number;
  n: number;
  montos: Cifra<string>;
  ofertas: Cifra<number>;
  dias: Cifra<number>;
  lista: CompraParecida[];
  valores: ResumenParecidas["valores"];
  conteo_ofertas: ResumenParecidas["conteoOfertas"];
  medidas: ResumenParecidas["medidas"];
}
