/** Lo que queda en lugar de un dato de paciente. En minúsculas: sobrevive a aTitulo. */
export const DATO_PERSONAL_OCULTO = "[dato personal oculto]";

/**
 * Detecta si un texto puede traer datos de un paciente. El ETL usa la misma
 * lista (POSIBLE_DATO_PERSONAL en packages/etl/src/cargar.ts).
 */
export const MARCAS_DATO_PERSONAL =
  /afiliaci[oó]n|afiliad[oa]\b|\bpaciente\b|\bbeneficiari[oa]\b|\ba nombre de\b|\b(?:dpi|cui)\b/iu;

/**
 * Oculta el nombre tras «paciente», «beneficiario» o «a nombre de», y el
 * número tras «afiliación», «DPI» o «CUI». Una sola regla para web, CSV y API.
 * Sin esas marcas no actúa. Solo detecta lo que sigue a esas palabras: no es
 * una protección total.
 */
export function ocultarDatosPersonales(texto: string): string {
  if (!MARCAS_DATO_PERSONAL.test(texto)) {
    return texto;
  }
  return ocultarNombres(ocultarNumeros(texto));
}

const NUMERO_PERSONAL =
  /((?:afiliaci[oó]n|afiliad[oa]|\bdpi|\bcui)\s*(?:n[oº°]\.?\s*)?[:#]?\s*)(\d(?:[\d\-/\s]*\d)?)/giu;

function ocultarNumeros(texto: string): string {
  return texto.replace(
    NUMERO_PERSONAL,
    (completo, antes: string, numero: string) =>
      // Un año («Afiliación 2026 compra anual») o un número corto no es una
      // afiliación ni un DPI: esos llevan 6 dígitos o más.
      numero.replace(/\D/gu, "").length < 6
        ? completo
        : `${antes}${DATO_PERSONAL_OCULTO}`,
  );
}

/** Palabras que cierran el nombre. */
const CORTE = new Set([
  "no",
  "con",
  "afiliacion",
  "afiliado",
  "afiliada",
  "fecha",
  "caso",
  "segun",
  "cirugia",
  "dpi",
  "carnet",
  "amparo",
  "para",
  "por",
  "que",
  "quien",
  "se",
  "en",
  // Lugares e instituciones: «paciente Hospital General…» no es un nombre.
  "hospital",
  "centro",
  "sanatorio",
  "clinica",
  "unidad",
  "servicio",
  "servicios",
  "area",
  "sala",
  "igss",
  "instituto",
  "programa",
  "departamento",
  "consulta",
  "emergencia",
  // Empresas e instituciones: «a nombre de Ferretería…» no es una persona.
  "empresa",
  "ferreteria",
  "distribuidora",
  "comercial",
  "comercializadora",
  "corporacion",
  "inversiones",
  "grupo",
  "municipalidad",
  "ministerio",
  "asociacion",
  "fundacion",
  "cooperativa",
]);

/** Tras «paciente», esto es descripción clínica: se salta y se sigue buscando. */
const NO_NOMBRE = new Set([
  "menor",
  "recien",
  "nacido",
  "nacida",
  "femenino",
  "masculino",
  "oncologico",
  "oncologica",
  "adulto",
  "adulta",
  "pediatrico",
  "pediatrica",
  "mayor",
  "renal",
  "cronico",
  "cronica",
  "hospitalizado",
  "ambulatorio",
  "diabetico",
  "diabetica",
  "critico",
  "critica",
  "nuevo",
  "nueva",
]);

const ENLACES = new Set(["de", "del", "la", "las", "los", "y"]);

const PALABRA = /^([\p{L}][\p{L}'’]*)([,.;:]?)(\s+|$)/u;

/** Palabras que pueden ir después de un nombre de una sola palabra. */
const TRAS_NOMBRE_CORTO =
  /^[,.;:]?\s*(?:afiliaci|afiliad|dpi\b|cui\b|carn[eé]t\b|no\.?\s*de\s*afiliac)/iu;

/** «a nombre de» solo cuenta si el texto también habla de un paciente. */
const OTRA_MARCA =
  /afiliaci[oó]n|afiliad[oa]\b|\bpaciente\b|\bbeneficiari[oa]\b|\b(?:dpi|cui)\b/iu;

/** Tras el «nombre», una razón social: es una empresa, no una persona. */
const RAZON_SOCIAL =
  /^[\s,.]*(?:sociedad\s+an[oó]nima|s\.\s?a\.|s\.?a\b|ltda\b|limitada\b|c[ií]a\b|compa[ñn][ií]a\b|sociedad\b)/iu;

function ocultarNombres(texto: string): string {
  const marca = /\b(paciente|beneficiari[oa]|a nombre de)\b(\s*:?\s*)/giu;
  const conOtraMarca = OTRA_MARCA.test(texto);
  let salida = "";
  let desde = 0;
  for (const coincidencia of texto.matchAll(marca)) {
    const inicio = coincidencia.index + coincidencia[0].length;
    if (inicio < desde) {
      continue;
    }
    if (
      !conOtraMarca &&
      coincidencia[1]?.toLocaleLowerCase("es-GT") === "a nombre de"
    ) {
      continue;
    }
    const resto = texto.slice(inicio);
    const saltado = largoDescriptores(resto);
    const largo = largoDelNombre(resto.slice(saltado));
    if (largo === 0 || RAZON_SOCIAL.test(resto.slice(saltado + largo))) {
      continue;
    }
    salida += texto.slice(desde, inicio + saltado) + DATO_PERSONAL_OCULTO;
    desde = inicio + saltado + largo;
  }
  return salida + texto.slice(desde);
}

/** Largo de las palabras clínicas («pediátrico», «adulto mayor») al inicio. */
function largoDescriptores(resto: string): number {
  let posicion = 0;
  for (;;) {
    const hallada = PALABRA.exec(resto.slice(posicion));
    if (hallada === null) {
      return posicion;
    }
    const [completa, palabra = "", puntuacion = ""] = hallada;
    if (!NO_NOMBRE.has(sinTilde(palabra.toLocaleLowerCase("es-GT")))) {
      return posicion;
    }
    posicion += completa.length;
    if (puntuacion !== "") {
      return posicion;
    }
  }
}

/** Largo del nombre al inicio de `resto`; 0 si no hay uno claro. */
function largoDelNombre(resto: string): number {
  let posicion = 0;
  let palabras = 0;
  let finNombre = 0;
  while (palabras < 8) {
    const hallada = PALABRA.exec(resto.slice(posicion));
    if (hallada === null) {
      break;
    }
    const [completa, palabra = "", puntuacion = ""] = hallada;
    const plana = sinTilde(palabra.toLocaleLowerCase("es-GT"));
    if (CORTE.has(plana)) {
      break;
    }
    palabras += 1;
    if (!ENLACES.has(plana)) {
      finNombre = posicion + palabra.length;
    }
    posicion += completa.length;
    if (puntuacion !== "") {
      break;
    }
  }
  const nombre = resto.slice(0, finNombre);
  const reales = nombre
    .split(/\s+/u)
    .filter((p) => !ENLACES.has(sinTilde(p.toLocaleLowerCase("es-GT"))));
  if (reales.length >= 2) {
    return finNombre;
  }
  // Una sola palabra solo es nombre si sigue la afiliación o el DPI.
  return reales.length === 1 && TRAS_NOMBRE_CORTO.test(resto.slice(finNombre))
    ? finNombre
    : 0;
}

function sinTilde(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "");
}

/** Para columnas que pueden venir nulas, como `tenders.title`. */
export function ocultarEnTitulo(texto: string | null): string | null {
  return texto === null ? null : ocultarDatosPersonales(texto);
}
