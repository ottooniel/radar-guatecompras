/**
 * El filtro de proveedor pide `GT-NIT-…`. Un NIT suelto (735442, 735442-K,
 * 620015K) se convierte. Otro identificador se deja igual.
 */
export function identificadorProveedor(valor: string): string {
  const limpio = valor.trim();
  const coincidencia = /^(?:GT-NIT-)?(\d{1,12})-?(K)?$/i.exec(limpio);
  if (coincidencia === null) {
    return limpio;
  }
  const digitos = coincidencia[1] ?? "";
  const verificador = coincidencia[2] === undefined ? "" : "K";
  return `GT-NIT-${digitos}${verificador}`;
}
