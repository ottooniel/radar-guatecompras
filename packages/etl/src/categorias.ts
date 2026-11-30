/**
 * Rubro aproximado a partir de UNSPSC. Guatecompras clasifica cada concurso en
 * 15 categorías propias, pero el OCDS no las publica. Aquí se deduce una de
 * ellas desde los códigos UNSPSC de los ítems. Es una aproximación: hay ítems
 * mal clasificados en origen (por ejemplo, diésel con un código de animales).
 */
export const CATEGORIAS = [
  "Alimentos y semillas",
  "Computación y telecomunicaciones",
  "Construcción y materiales afines",
  "Electricidad y aire acondicionado",
  "Limpieza, fumigación y artículos afines",
  "Muebles y mobiliario de oficina",
  "Papelería y artículos de librería",
  "Publicidad, campañas y vallas",
  "Salud e insumos hospitalarios",
  "Seguridad y armamento",
  "Seguros, fianzas y servicios bancarios",
  "Textiles, ropa y calzado",
  "Transporte, repuestos y combustibles",
  "Otros tipos de bienes o servicios",
  "Bienes Inmuebles",
] as const;
export type Categoria = (typeof CATEGORIAS)[number];

const OTROS: Categoria = "Otros tipos de bienes o servicios";

/** Segmento UNSPSC (2 dígitos) → categoría. Lo que no está va a «Otros». */
const POR_SEGMENTO: Readonly<Record<string, Categoria>> = {
  "10": "Alimentos y semillas",
  "14": "Papelería y artículos de librería",
  "15": "Transporte, repuestos y combustibles",
  "22": "Construcción y materiales afines",
  "25": "Transporte, repuestos y combustibles",
  "26": "Electricidad y aire acondicionado",
  "27": "Construcción y materiales afines",
  "30": "Construcción y materiales afines",
  "31": "Construcción y materiales afines",
  "32": "Computación y telecomunicaciones",
  "39": "Electricidad y aire acondicionado",
  "40": "Electricidad y aire acondicionado",
  "41": "Salud e insumos hospitalarios",
  "42": "Salud e insumos hospitalarios",
  "43": "Computación y telecomunicaciones",
  "44": "Papelería y artículos de librería",
  "46": "Seguridad y armamento",
  "47": "Limpieza, fumigación y artículos afines",
  "50": "Alimentos y semillas",
  "51": "Salud e insumos hospitalarios",
  "53": "Textiles, ropa y calzado",
  "55": "Papelería y artículos de librería",
  "56": "Muebles y mobiliario de oficina",
  "72": "Construcción y materiales afines",
  "76": "Limpieza, fumigación y artículos afines",
  "78": "Transporte, repuestos y combustibles",
  "82": "Publicidad, campañas y vallas",
  "84": "Seguros, fianzas y servicios bancarios",
  "85": "Salud e insumos hospitalarios",
  "92": "Seguridad y armamento",
  "95": "Bienes Inmuebles",
};

/** Familia UNSPSC (4 dígitos) que manda sobre su segmento. */
const POR_FAMILIA: Readonly<Record<string, Categoria>> = {
  // Textiles y telas, dentro de materias primas.
  "1110": "Textiles, ropa y calzado",
  "1116": "Textiles, ropa y calzado",
  // Control de plagas, dentro de servicios de construcción y mantenimiento.
  "7210": "Limpieza, fumigación y artículos afines",
  // Publicidad, dentro de servicios de gestión.
  "8014": "Publicidad, campañas y vallas",
  // Servicios de informática, dentro de servicios de ingeniería.
  "8111": "Computación y telecomunicaciones",
  "8116": "Computación y telecomunicaciones",
  // Telecomunicaciones, dentro de servicios públicos.
  "8311": "Computación y telecomunicaciones",
  "8312": "Computación y telecomunicaciones",
  // Señalización y vallas, dentro de impresos.
  "5512": "Publicidad, campañas y vallas",
  // Servicio de alimentación, dentro de viajes y hospedaje.
  "9010": "Alimentos y semillas",
};

export function categoriaDeUnspsc(
  codigo: string | null | undefined,
): Categoria | null {
  const limpio = (codigo ?? "").trim();
  if (!/^\d{4,8}$/.test(limpio)) {
    return null;
  }
  return (
    POR_FAMILIA[limpio.slice(0, 4)] ?? POR_SEGMENTO[limpio.slice(0, 2)] ?? OTROS
  );
}

/**
 * Filas `(prefijo, categoria)` para un VALUES de SQL. Las familias van primero
 * y la consulta toma el prefijo más largo que coincide.
 */
export function prefijosCategoria(): {
  prefijo: string;
  categoria: Categoria;
}[] {
  return [
    ...Object.entries(POR_FAMILIA).map(([prefijo, categoria]) => ({
      prefijo,
      categoria,
    })),
    ...Object.entries(POR_SEGMENTO).map(([prefijo, categoria]) => ({
      prefijo,
      categoria,
    })),
  ];
}

export const CATEGORIA_OTROS = OTROS;
