/**
 * Clave de producto para comparar compras: la descripción sin tildes,
 * mayúsculas ni signos. El UNSPSC no sirve: Guatecompras le pone el mismo
 * código a productos distintos (51111716: bevacizumab, rituximab, baricitinib).
 */

/** Con menos letras y números que esto, la descripción no identifica nada. */
export const MINIMO_DESCRIPCION = 4;

/**
 * La descripción normalizada, en Postgres, sobre `columna` (texto SQL de
 * confianza, nunca de la persona). Con translate y no unaccent: unaccent no es
 * inmutable y no se puede indexar.
 */
function descripcionPlanaSql(columna: string): string {
  return `trim(regexp_replace(translate(lower(${columna}),'áéíóúüñ','aeiouun'),'[^a-z0-9]+',' ','g'))`;
}

/**
 * La clave, tal cual está indexada en items (0015_items_producto_idx.sql). Si
 * cambia aquí sin una migración nueva, la consulta deja de usar el índice.
 */
export function claveProductoSql(columna: string): string {
  return `md5(${descripcionPlanaSql(columna)})::uuid`;
}

/** Vacía, nula o muy corta: no se compara. */
export function descripcionSirveSql(columna: string): string {
  return `length(${descripcionPlanaSql(columna)}) >= ${MINIMO_DESCRIPCION}`;
}
