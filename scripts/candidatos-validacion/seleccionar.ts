import {
  CATEGORIA_OTROS,
  categoriaDeUnspsc,
  type Categoria,
} from "../../packages/etl/src/categorias";

/**
 * Adjudicación ya cruzada: el proveedor del award está en parties con rol
 * supplier, el estado es activo, la fecha cae en el periodo y el monto es GTQ.
 * `proveedorId` solo sirve para agrupar en memoria. No sale en el CSV ni en el
 * markdown.
 */
export interface Adjudicacion {
  proveedorId: string;
  nombre: string;
  ocid: string;
  adjudicacionId: string;
  monto: number;
  institucion: string;
  fechaIso: string;
  unspsc: readonly string[];
  descripciones: readonly string[];
}

export type TipoProveedor = "empresa" | "persona_individual";

export type MotivoExclusion =
  "entidad_publica" | "banco" | "aseguradora" | "distribuidora_grande";

export interface Candidato {
  categoria: string;
  categoriaDudosa: boolean;
  tipo: TipoProveedor;
  nombre: string;
  adjudicaciones: number;
  montoTotal: number;
  mediana: number;
  instituciones: number;
  ocids: string[];
}

export interface Resumen {
  proveedoresDistintos: number;
  excluidos: Record<MotivoExclusion, number>;
  fueraDeRango: number;
  medianaAlta: number;
  totalAlto: number;
  pocasInstituciones: number;
  sinEjemplos: number;
  pasan: number;
  enLista: number;
  empresas: number;
  personas: number;
  porCategoria: { categoria: string; n: number; dudosas: number }[];
  minAdjudicaciones: number | null;
  maxAdjudicaciones: number | null;
  maxMediana: number | null;
  minInstituciones: number | null;
}

export const MIN_ADJUDICACIONES = 3;
export const MAX_ADJUDICACIONES = 40;
export const MAX_MEDIANA = 90_000;
export const MAX_TOTAL = 600_000;
export const MIN_INSTITUCIONES = 2;
export const MIN_POR_CATEGORIA = 3;
export const MAX_POR_CATEGORIA = 6;
export const MAX_LISTA = 40;
export const MIN_LISTA = 25;
export const SIN_RUBRO = "Sin rubro deducido";

export const COLUMNAS_CSV = [
  "categoria",
  "categoria_dudosa",
  "tipo",
  "nombre",
  "adjudicaciones",
  "monto_total",
  "monto_mediana",
  "instituciones",
  "ocid_1",
  "ocid_2",
  "ocid_3",
] as const;

const MOTIVOS: readonly MotivoExclusion[] = [
  "entidad_publica",
  "banco",
  "aseguradora",
  "distribuidora_grande",
];

/** Frases sobre el nombre ya normalizado (mayúsculas, sin tildes). */
const EXCLUSIONES: readonly { motivo: MotivoExclusion; patron: RegExp }[] = [
  {
    motivo: "entidad_publica",
    patron:
      /\b(MINISTERIO|MUNICIPALIDAD|MUNICIPIO|GOBERNACION|CONTRALORIA|CONGRESO DE LA REPUBLICA|ORGANISMO JUDICIAL|CORTE SUPREMA|CORTE DE CONSTITUCIONALIDAD|PROCURADURIA|UNIVERSIDAD DE SAN CARLOS|EMPRESA MUNICIPAL|MANCOMUNIDAD|SUPERINTENDENCIA|DIRECCION GENERAL|DIARIO DE CENTRO AMERICA|TIPOGRAFIA NACIONAL|INSTITUTO GUATEMALTECO|INSTITUTO NACIONAL|BANCO DE GUATEMALA|IGSS|CONSEJO NACIONAL|SECRETARIA GENERAL|SECRETARIA DE|INTECAP|INSTITUTO TECNICO DE CAPACITACION Y PRODUCTIVIDAD|INSTITUTO DE RECREACION DE LOS TRABAJADORES)\b/,
  },
  {
    motivo: "banco",
    patron: /\b(BANCO|BANRURAL|FINANCIERA)\b/,
  },
  {
    motivo: "aseguradora",
    patron:
      /\b(ASEGURADORA|SEGUROS|AFIANZADORA|FIANZAS|REASEGURO|REASEGURADORA)\b/,
  },
  {
    motivo: "distribuidora_grande",
    patron:
      /\b(PRICESMART|WALMART|WAL MART|OPERADORA DE TIENDAS|UNISUPER|MAXI DESPENSA|DESPENSA FAMILIAR|ALMACENES PAIZ|SUPERMERCADOS LA TORRE|CEMACO|ELEKTRA|CURACAO|COMUNICACIONES CELULARES|TELEFONICA|MERCK|BAYER|PFIZER|ROCHE|ABBOTT|RICOH|NESTLE|BIMBO|CEMENTOS PROGRESO|CERVECERIA CENTRO AMERICANA|POLLO CAMPERO|COCA COLA|ENERGUATE|EEGSA|DEOCSA|DEORSA|EMPRESA ELECTRICA|PUMA ENERGY|SHELL|DISAGRO|MOLINOS MODERNOS)\b/,
  },
];

const MARCA_EMPRESA =
  /\b(S A|SA|SOCIEDAD ANONIMA|LTDA|LIMITADA|S DE R L|S R L|SOCIEDAD CIVIL|COMPANIA|CIA|COOPERATIVA|INC|CORP|LLC)\b/;

const PISTAS: readonly { categoria: Categoria; patron: RegExp }[] = [
  {
    categoria: "Alimentos y semillas",
    patron:
      /\b(ALIMENTOS?|VIVERES|SEMILLAS?|LECHE|CARNES?|FRUTAS?|VERDURAS?|TORTILLAS?|GRANOS BASICOS)\b/,
  },
  {
    categoria: "Computación y telecomunicaciones",
    patron:
      /\b(COMPUTADORAS?|LAPTOPS?|IMPRESORAS?|TONERS?|SOFTWARE|SERVIDORES?)\b/,
  },
  {
    categoria: "Construcción y materiales afines",
    patron: /\b(CEMENTO|BLOCKS?|VARILLAS?|PINTURA|CONSTRUCCION)\b/,
  },
  {
    categoria: "Electricidad y aire acondicionado",
    patron: /\b(AIRE ACONDICIONADO|LUMINARIAS?|CABLE ELECTRICO)\b/,
  },
  {
    categoria: "Limpieza, fumigación y artículos afines",
    patron: /\b(LIMPIEZA|DESINFECTANTES?|JABONES?|FUMIGACION|DETERGENTES?)\b/,
  },
  {
    categoria: "Muebles y mobiliario de oficina",
    patron: /\b(ESCRITORIOS?|ARCHIVEROS?|MOBILIARIO)\b/,
  },
  {
    categoria: "Papelería y artículos de librería",
    patron: /\b(PAPELERIA|CUADERNOS?|PAPEL BOND|LAPICES)\b/,
  },
  {
    categoria: "Publicidad, campañas y vallas",
    patron: /\b(PUBLICIDAD|VALLAS?|BANNERS?)\b/,
  },
  {
    categoria: "Salud e insumos hospitalarios",
    patron: /\b(MEDICAMENTOS?|JERINGAS?|INSUMOS MEDICOS|GUANTES MEDICOS)\b/,
  },
  {
    categoria: "Textiles, ropa y calzado",
    patron: /\b(UNIFORMES?|CALZADO|ZAPATOS?|TELAS?)\b/,
  },
  {
    categoria: "Transporte, repuestos y combustibles",
    patron: /\b(COMBUSTIBLE|DIESEL|GASOLINA|LLANTAS?|REPUESTOS?)\b/,
  },
  {
    categoria: "Seguros, fianzas y servicios bancarios",
    patron: /\b(SEGUROS?|FIANZAS?|POLIZA)\b/,
  },
  {
    categoria: "Seguridad y armamento",
    patron: /\b(MUNICIONES?|CHALECOS ANTIBALAS|ARMAMENTO)\b/,
  },
  {
    categoria: "Bienes Inmuebles",
    patron:
      /\b(ARRENDAMIENTO DE LOCAL|ARRENDAMIENTO DE INMUEBLE|ALQUILER DE EDIFICIO)\b/,
  },
];

export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/ +/g, " ");
}

export function tipoDeNombre(nombre: string): TipoProveedor {
  return MARCA_EMPRESA.test(normalizar(nombre))
    ? "empresa"
    : "persona_individual";
}

export function motivoExclusion(nombre: string): MotivoExclusion | null {
  const limpio = normalizar(nombre);
  for (const regla of EXCLUSIONES) {
    if (regla.patron.test(limpio)) {
      return regla.motivo;
    }
  }
  return null;
}

export function mediana(montos: readonly number[]): number {
  if (montos.length === 0) {
    throw new Error("La mediana pide al menos un monto");
  }
  const orden = [...montos].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  const alto = orden[medio];
  if (alto === undefined) {
    throw new Error("La mediana no encontró el valor central");
  }
  if (orden.length % 2 === 1) {
    return alto;
  }
  const bajo = orden[medio - 1];
  if (bajo === undefined) {
    throw new Error("La mediana no encontró el valor central");
  }
  return (bajo + alto) / 2;
}

export function cumpleFiltros(fila: Candidato): boolean {
  return (
    fila.adjudicaciones >= MIN_ADJUDICACIONES &&
    fila.adjudicaciones <= MAX_ADJUDICACIONES &&
    fila.mediana < MAX_MEDIANA &&
    fila.montoTotal < MAX_TOTAL &&
    fila.instituciones >= MIN_INSTITUCIONES &&
    fila.ocids.length >= 2 &&
    fila.ocids.length <= 3 &&
    motivoExclusion(fila.nombre) === null
  );
}

interface Agregado extends Candidato {
  puesto: number;
}

export function construirLista(adjudicaciones: readonly Adjudicacion[]): {
  lista: Candidato[];
  resumen: Resumen;
} {
  const porProveedor = agrupar(adjudicarUnicas(adjudicaciones));
  const excluidos = vacios();
  let fueraDeRango = 0;
  let medianaAlta = 0;
  let totalAlto = 0;
  let pocasInstituciones = 0;
  let sinEjemplos = 0;
  const pasan: Agregado[] = [];

  for (const agregado of porProveedor) {
    const motivo = motivoExclusion(agregado.nombre);
    if (motivo !== null) {
      excluidos[motivo] += 1;
      continue;
    }
    if (
      agregado.adjudicaciones < MIN_ADJUDICACIONES ||
      agregado.adjudicaciones > MAX_ADJUDICACIONES
    ) {
      fueraDeRango += 1;
      continue;
    }
    if (agregado.mediana >= MAX_MEDIANA) {
      medianaAlta += 1;
      continue;
    }
    if (agregado.montoTotal >= MAX_TOTAL) {
      totalAlto += 1;
      continue;
    }
    if (agregado.instituciones < MIN_INSTITUCIONES) {
      pocasInstituciones += 1;
      continue;
    }
    if (agregado.ocids.length < 2) {
      sinEjemplos += 1;
      continue;
    }
    pasan.push(agregado);
  }

  const lista = ordenarSalida(elegir(pasan));
  const porCategoria = new Map<string, { n: number; dudosas: number }>();
  for (const fila of lista) {
    const previo = porCategoria.get(fila.categoria) ?? { n: 0, dudosas: 0 };
    previo.n += 1;
    if (fila.categoriaDudosa) {
      previo.dudosas += 1;
    }
    porCategoria.set(fila.categoria, previo);
  }

  return {
    lista,
    resumen: {
      proveedoresDistintos: porProveedor.length,
      excluidos,
      fueraDeRango,
      medianaAlta,
      totalAlto,
      pocasInstituciones,
      sinEjemplos,
      pasan: pasan.length,
      enLista: lista.length,
      empresas: lista.filter((fila) => fila.tipo === "empresa").length,
      personas: lista.filter((fila) => fila.tipo === "persona_individual")
        .length,
      porCategoria: [...porCategoria.entries()]
        .sort((a, b) => a[0].localeCompare(b[0], "es"))
        .map(([categoria, conteo]) => ({ categoria, ...conteo })),
      minAdjudicaciones: extremo(
        lista,
        (fila) => fila.adjudicaciones,
        Math.min,
      ),
      maxAdjudicaciones: extremo(
        lista,
        (fila) => fila.adjudicaciones,
        Math.max,
      ),
      maxMediana: extremo(lista, (fila) => fila.mediana, Math.max),
      minInstituciones: extremo(lista, (fila) => fila.instituciones, Math.min),
    },
  };
}

export function dinero(valor: number): string {
  return (Math.round((valor + Number.EPSILON) * 100) / 100).toFixed(2);
}

export function quetzales(valor: number): string {
  const texto = dinero(valor);
  const punto = texto.indexOf(".");
  const entero = texto.slice(0, punto);
  const decimales = texto.slice(punto);
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `Q${conMiles}${decimales}`;
}

export function aCsv(lista: readonly Candidato[]): string {
  const filas = lista.map((fila) =>
    [
      fila.categoria,
      fila.categoriaDudosa ? "si" : "no",
      fila.tipo,
      fila.nombre,
      String(fila.adjudicaciones),
      dinero(fila.montoTotal),
      dinero(fila.mediana),
      String(fila.instituciones),
      fila.ocids[0] ?? "",
      fila.ocids[1] ?? "",
      fila.ocids[2] ?? "",
    ]
      .map(csvCampo)
      .join(","),
  );
  return `${[COLUMNAS_CSV.join(","), ...filas].join("\n")}\n`;
}

export function aMarkdown(
  lista: readonly Candidato[],
  resumen: Resumen,
  meses: readonly string[],
): string {
  const lineas = [
    "# Candidatos para validación",
    "",
    "Proveedores con adjudicaciones publicadas en los paquetes OCDS de septiembre, octubre y noviembre de 2026. Sirve para elegir a quién contactar. Los números cuentan adjudicaciones y montos: no describen la conducta de nadie.",
    "",
    "Criterios: entre 3 y 40 adjudicaciones vigentes en el periodo, mediana menor a Q90,000, monto total menor a Q600,000 y al menos 2 instituciones compradoras. Entre 3 y 6 por categoría cuando la lista llega a 40, y nunca más de 6. Dentro de la categoría se ordena por adjudicaciones y luego por instituciones. Si una categoría no llena esos 6 con empresas, puede entrar una persona individual, marcada.",
    "",
    "La categoría se deduce del código UNSPSC de los ítems (el mismo rubro aproximado del ETL) o, si no hay código, de la descripción. No es la categoría oficial de Guatecompras. Cuando no se puede deducir, la fila queda marcada como dudosa.",
    "",
    "No hay teléfono, correo, dirección, NIT, DPI ni nombres de personas de contacto.",
    "",
    "## Resumen",
    "",
    `- Meses: ${meses.join(", ")}`,
    `- Proveedores en la lista: ${resumen.enLista}`,
    `- Empresas: ${resumen.empresas}`,
    `- Personas individuales: ${resumen.personas}`,
    `- Adjudicaciones: mínimo ${textoNumero(resumen.minAdjudicaciones)}, máximo ${textoNumero(resumen.maxAdjudicaciones)}`,
    `- Mediana más alta: ${resumen.maxMediana === null ? "sin datos" : quetzales(resumen.maxMediana)}`,
    `- Excluidos por monto total de Q600,000 o más: ${resumen.totalAlto}`,
    `- Instituciones: mínimo ${textoNumero(resumen.minInstituciones)}`,
    `- Pasan los filtros antes del tope por categoría: ${resumen.pasan}`,
    "",
  ];

  let categoriaActual = "";
  for (const fila of lista) {
    if (fila.categoria !== categoriaActual) {
      if (categoriaActual !== "") {
        lineas.push("");
      }
      categoriaActual = fila.categoria;
      lineas.push(`## ${categoriaActual}`, "");
      lineas.push(
        "| Proveedor | Tipo | Adjudicaciones | Mediana | Total | Instituciones | Dudosa | Ejemplos |",
        "| --- | --- | ---: | ---: | ---: | ---: | --- | --- |",
      );
    }
    const ejemplos = fila.ocids
      .map((ocid) => `[${ocid}](https://ocds.guatecompras.gt/record/${ocid})`)
      .join(", ");
    lineas.push(
      `| ${celda(fila.nombre)} | ${fila.tipo} | ${fila.adjudicaciones} | ${quetzales(fila.mediana)} | ${quetzales(fila.montoTotal)} | ${fila.instituciones} | ${fila.categoriaDudosa ? "sí" : "no"} | ${ejemplos} |`,
    );
  }
  if (lista.length > 0) {
    lineas.push("");
  }
  return `${lineas.join("\n")}\n`;
}

function vacios(): Record<MotivoExclusion, number> {
  return {
    entidad_publica: 0,
    banco: 0,
    aseguradora: 0,
    distribuidora_grande: 0,
  };
}

function adjudicarUnicas(
  adjudicaciones: readonly Adjudicacion[],
): Adjudicacion[] {
  const porClave = new Map<string, Adjudicacion>();
  for (const fila of adjudicaciones) {
    const clave = `${fila.proveedorId}\u0000${fila.adjudicacionId}`;
    const previa = porClave.get(clave);
    if (previa === undefined || fila.fechaIso > previa.fechaIso) {
      porClave.set(clave, fila);
    }
  }
  return [...porClave.values()];
}

function agrupar(adjudicaciones: readonly Adjudicacion[]): Agregado[] {
  const grupos = new Map<string, Adjudicacion[]>();
  for (const fila of adjudicaciones) {
    const grupo = grupos.get(fila.proveedorId);
    if (grupo === undefined) {
      grupos.set(fila.proveedorId, [fila]);
    } else {
      grupo.push(fila);
    }
  }
  return [...grupos.values()].map((filas) => agregar(filas));
}

function agregar(filas: readonly Adjudicacion[]): Agregado {
  const nombre = elegirNombre(filas);
  const montos = filas.map((fila) => fila.monto);
  const instituciones = new Set(
    filas
      .map((fila) => normalizar(fila.institucion))
      .filter((nombreInstitucion) => nombreInstitucion.length > 0),
  );
  const rubro = rubroDe(filas);
  return {
    categoria: rubro.categoria,
    categoriaDudosa: rubro.dudosa,
    tipo: tipoDeNombre(nombre),
    nombre,
    adjudicaciones: filas.length,
    montoTotal: montos.reduce((suma, monto) => suma + monto, 0),
    mediana: mediana(montos),
    instituciones: instituciones.size,
    ocids: ejemplos(filas),
    puesto: 0,
  };
}

function elegirNombre(filas: readonly Adjudicacion[]): string {
  const porNombre = new Map<string, { n: number; ultima: string }>();
  for (const fila of filas) {
    const nombre = fila.nombre.trim();
    const previo = porNombre.get(nombre) ?? { n: 0, ultima: "" };
    previo.n += 1;
    if (fila.fechaIso > previo.ultima) {
      previo.ultima = fila.fechaIso;
    }
    porNombre.set(nombre, previo);
  }
  const elegido = [...porNombre.entries()].sort((a, b) => {
    if (b[1].n !== a[1].n) {
      return b[1].n - a[1].n;
    }
    if (a[1].ultima !== b[1].ultima) {
      return a[1].ultima < b[1].ultima ? 1 : -1;
    }
    return a[0].localeCompare(b[0], "es");
  })[0];
  if (elegido === undefined) {
    throw new Error("Un proveedor quedó sin nombre");
  }
  return elegido[0];
}

function ejemplos(filas: readonly Adjudicacion[]): string[] {
  const orden = [...filas].sort((a, b) => {
    if (a.fechaIso !== b.fechaIso) {
      return a.fechaIso < b.fechaIso ? 1 : -1;
    }
    return a.ocid.localeCompare(b.ocid);
  });
  const vistos = new Set<string>();
  const ocids: string[] = [];
  for (const fila of orden) {
    if (vistos.has(fila.ocid)) {
      continue;
    }
    vistos.add(fila.ocid);
    ocids.push(fila.ocid);
    if (ocids.length === 3) {
      break;
    }
  }
  return ocids;
}

function rubroDe(filas: readonly Adjudicacion[]): {
  categoria: string;
  dudosa: boolean;
} {
  const cuentas = new Map<string, number>();
  let votaron = 0;
  for (const fila of filas) {
    const voto = votoDe(fila);
    if (voto === null) {
      continue;
    }
    votaron += 1;
    cuentas.set(voto, (cuentas.get(voto) ?? 0) + 1);
  }
  const modo = moda(cuentas);
  if (votaron === 0 || modo === null) {
    return { categoria: SIN_RUBRO, dudosa: true };
  }
  const ganados = cuentas.get(modo) ?? 0;
  const especifica = modo !== CATEGORIA_OTROS;
  // Hace falta mayoría estricta. La mitad, o «Otros», no alcanza para deducir el rubro.
  return {
    categoria: modo,
    dudosa: !especifica || ganados * 2 <= filas.length,
  };
}

function votoDe(fila: Adjudicacion): Categoria | null {
  const cuentas = new Map<Categoria, number>();
  for (const codigo of fila.unspsc) {
    const categoria = categoriaDeUnspsc(codigo);
    if (categoria === null) {
      continue;
    }
    cuentas.set(categoria, (cuentas.get(categoria) ?? 0) + 1);
  }
  const modo = moda(cuentas);
  if (modo !== null) {
    return modo;
  }
  if (cuentas.size > 0) {
    return null;
  }
  return categoriaPorDescripcion(fila.descripciones);
}

function categoriaPorDescripcion(
  descripciones: readonly string[],
): Categoria | null {
  const texto = normalizar(descripciones.join(" "));
  if (texto.length === 0) {
    return null;
  }
  const halladas = new Set<Categoria>();
  for (const pista of PISTAS) {
    if (pista.patron.test(texto)) {
      halladas.add(pista.categoria);
    }
  }
  if (halladas.size !== 1) {
    return null;
  }
  return [...halladas][0] ?? null;
}

function moda<T extends string>(cuentas: ReadonlyMap<T, number>): T | null {
  let ganador: T | null = null;
  let mejor = 0;
  let empate = false;
  for (const [clave, n] of cuentas) {
    if (n > mejor) {
      ganador = clave;
      mejor = n;
      empate = false;
    } else if (n === mejor) {
      empate = true;
    }
  }
  return empate ? null : ganador;
}

function elegir(pasan: readonly Agregado[]): Candidato[] {
  const grupos = new Map<string, Agregado[]>();
  for (const fila of pasan) {
    const grupo = grupos.get(fila.categoria);
    if (grupo === undefined) {
      grupos.set(fila.categoria, [fila]);
    } else {
      grupo.push(fila);
    }
  }
  const categorias = [...grupos.keys()].sort((a, b) =>
    a.localeCompare(b, "es"),
  );
  const cupos = new Map<string, Agregado[]>();
  for (const categoria of categorias) {
    const ordenados = [...(grupos.get(categoria) ?? [])].sort(compararCupo);
    cupos.set(
      categoria,
      ordenados.slice(0, MAX_POR_CATEGORIA).map((fila, indice) => ({
        ...fila,
        puesto: indice,
      })),
    );
  }
  const totalCupos = [...cupos.values()].reduce(
    (suma, filas) => suma + filas.length,
    0,
  );
  if (totalCupos <= MAX_LISTA) {
    return categorias.flatMap((categoria) => cupos.get(categoria) ?? []);
  }

  // Con la lista llena, cada categoría que entra trae entre 3 y 6.
  const activas = categorias.filter(
    (categoria) => (cupos.get(categoria)?.length ?? 0) >= MIN_POR_CATEGORIA,
  );
  while (activas.length * MIN_POR_CATEGORIA > MAX_LISTA) {
    activas.sort((a, b) => {
      const fa = cupos.get(a)?.[MIN_POR_CATEGORIA - 1];
      const fb = cupos.get(b)?.[MIN_POR_CATEGORIA - 1];
      if (fa === undefined || fb === undefined) {
        return a.localeCompare(b, "es");
      }
      const datos = compararSalida(fb, fa);
      if (datos !== 0) {
        return datos;
      }
      return b.localeCompare(a, "es");
    });
    activas.shift();
  }
  const ordenActivas = [...activas].sort((a, b) => a.localeCompare(b, "es"));
  const elegidos: Agregado[] = [];
  for (let puesto = 0; puesto < MIN_POR_CATEGORIA; puesto += 1) {
    for (const categoria of ordenActivas) {
      const fila = cupos.get(categoria)?.[puesto];
      if (fila !== undefined) {
        elegidos.push(fila);
      }
    }
  }
  for (
    let puesto = MIN_POR_CATEGORIA;
    puesto < MAX_POR_CATEGORIA && elegidos.length < MAX_LISTA;
    puesto += 1
  ) {
    const ronda = ordenActivas
      .map((categoria) => cupos.get(categoria)?.[puesto])
      .filter((fila): fila is Agregado => fila !== undefined)
      .sort((a, b) => {
        const datos = compararSalida(a, b);
        if (datos !== 0) {
          return datos;
        }
        return a.categoria.localeCompare(b.categoria, "es");
      });
    const faltan = MAX_LISTA - elegidos.length;
    elegidos.push(...ronda.slice(0, faltan));
  }
  return elegidos;
}

/** Empresa antes que persona, y dentro de eso más adjudicaciones y luego más instituciones. */
function compararCupo(a: Agregado, b: Agregado): number {
  const tipo = rangoTipo(a.tipo) - rangoTipo(b.tipo);
  if (tipo !== 0) {
    return tipo;
  }
  return compararSalida(a, b);
}

function compararSalida(a: Candidato, b: Candidato): number {
  if (b.adjudicaciones !== a.adjudicaciones) {
    return b.adjudicaciones - a.adjudicaciones;
  }
  if (b.instituciones !== a.instituciones) {
    return b.instituciones - a.instituciones;
  }
  const tipo = rangoTipo(a.tipo) - rangoTipo(b.tipo);
  if (tipo !== 0) {
    return tipo;
  }
  return a.nombre.localeCompare(b.nombre, "es");
}

function ordenarSalida(filas: readonly Candidato[]): Candidato[] {
  return [...filas].sort((a, b) => {
    const categoria = a.categoria.localeCompare(b.categoria, "es");
    if (categoria !== 0) {
      return categoria;
    }
    return compararSalida(a, b);
  });
}

function rangoTipo(tipo: TipoProveedor): number {
  switch (tipo) {
    case "empresa":
      return 0;
    case "persona_individual":
      return 1;
    default: {
      const agotado: never = tipo;
      return agotado;
    }
  }
}

function extremo(
  lista: readonly Candidato[],
  leer: (fila: Candidato) => number,
  reducir: (a: number, b: number) => number,
): number | null {
  const primero = lista[0];
  if (primero === undefined) {
    return null;
  }
  let mejor = leer(primero);
  for (const fila of lista.slice(1)) {
    mejor = reducir(mejor, leer(fila));
  }
  return mejor;
}

function csvCampo(valor: string): string {
  if (/[",\n\r]/.test(valor)) {
    return `"${valor.replaceAll('"', '""')}"`;
  }
  return valor;
}

function celda(valor: string): string {
  return valor.replaceAll("|", "\\|").replaceAll("\n", " ");
}

function textoNumero(valor: number | null): string {
  return valor === null ? "sin datos" : String(valor);
}

export function motivosExclusion(): readonly MotivoExclusion[] {
  return MOTIVOS;
}
