/** Lo que queda en lugar de un dato de paciente. En minúsculas: sobrevive a aTitulo. */
export const DATO_PERSONAL_OCULTO = "[dato personal oculto]";

/**
 * Oculta el nombre tras «paciente» y el número tras «afiliación». Una sola
 * regla para web, CSV y API. Sin «paciente» ni «afiliación» no actúa.
 */
export function ocultarDatosPersonales(texto: string): string {
  if (!/afiliaci[oó]n|afiliad[oa]\b|\bpaciente\b/iu.test(texto)) {
    return texto;
  }
  return ocultarNombres(ocultarAfiliaciones(texto));
}

const AFILIACION =
  /((?:afiliaci[oó]n|afiliad[oa])\s*(?:n[oº°]\.?\s*)?[:#]?\s*)(\d(?:[\d\-/\s]*\d)?)/giu;

function ocultarAfiliaciones(texto: string): string {
  return texto.replace(AFILIACION, `$1${DATO_PERSONAL_OCULTO}`);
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
  "se",
  "en",
]);

/** Tras «paciente», esto es descripción clínica, no un nombre. */
const NO_NOMBRE = new Set([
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

function ocultarNombres(texto: string): string {
  const marca = /\bpaciente\b(\s*:?\s*)/giu;
  let salida = "";
  let desde = 0;
  for (const coincidencia of texto.matchAll(marca)) {
    const inicio = coincidencia.index + coincidencia[0].length;
    if (inicio < desde) {
      continue;
    }
    const largo = largoDelNombre(texto.slice(inicio));
    if (largo === 0) {
      continue;
    }
    salida += texto.slice(desde, inicio) + DATO_PERSONAL_OCULTO;
    desde = inicio + largo;
  }
  return salida + texto.slice(desde);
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
    if (CORTE.has(plana) || (palabras === 0 && NO_NOMBRE.has(plana))) {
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
  return reales.length >= 2 ? finNombre : 0;
}

function sinTilde(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "");
}

/** Para columnas que pueden venir nulas, como `tenders.title`. */
export function ocultarEnTitulo(texto: string | null): string | null {
  return texto === null ? null : ocultarDatosPersonales(texto);
}
