import { ocultarDatosPersonales } from "./datos-personales";
import { DEPARTAMENTOS, INSTITUCIONES, MUNICIPIOS } from "./lugares";

const MARCAS: { patron: RegExp; token: string; texto: string }[] = [
  {
    patron: /(?<!\p{L})s\.\s*a\.(?!\p{L})/gu,
    token: "\uE000",
    texto: "S. A.",
  },
  { patron: /\bunspsc\b/gu, token: "\uE001", texto: "UNSPSC" },
  { patron: /\blce\b/gu, token: "\uE002", texto: "LCE" },
  { patron: /\bnit\b/gu, token: "\uE003", texto: "NIT" },
  { patron: /\bnog\b/gu, token: "\uE004", texto: "NOG" },
  { patron: /\bong\b/gu, token: "\uE005", texto: "ONG" },
  { patron: /\binde\b/gu, token: "\uE006", texto: "INDE" },
  { patron: /\bpnc\b/gu, token: "\uE007", texto: "PNC" },
  { patron: /\bigss\b/gu, token: "\uE008", texto: "IGSS" },
  { patron: /\bmspas\b/gu, token: "\uE009", texto: "MSPAS" },
  { patron: /\bmaga\b/gu, token: "\uE00A", texto: "MAGA" },
  { patron: /\bmicivi\b/gu, token: "\uE00B", texto: "MICIVI" },
  { patron: /\bmineduc\b/gu, token: "\uE00C", texto: "MINEDUC" },
  { patron: /\brenap\b/gu, token: "\uE00D", texto: "RENAP" },
  { patron: /\busac\b/gu, token: "\uE00E", texto: "USAC" },
  { patron: /\bconred\b/gu, token: "\uE00F", texto: "CONRED" },
];

/** Separa un código del resto del título. Las marcas usan U+E000…U+E00F. */
const HUECO = "\uE010";

const VOCAL: Record<string, string> = {
  a: "[aá]",
  e: "[eé]",
  i: "[ií]",
  o: "[oó]",
  u: "[uúü]",
};

interface Frase {
  regex: RegExp;
  texto: string;
}

let frasesCache: Frase[] | undefined;

const DEPARTAMENTO_POR_PLANO = new Map(
  DEPARTAMENTOS.map((nombre) => [planoDe(nombre), nombre]),
);

/**
 * Quita los «<br />» que traen algunos títulos del HTML de Guatecompras y
 * junta los espacios. Oculta datos de pacientes. No cambia mayúsculas.
 */
export function limpiarTitulo(texto: string): string {
  return ocultarDatosPersonales(
    texto
      .replace(/<br\s*\/?>/gi, " ")
      .trim()
      .replace(/\s+/g, " "),
  );
}

/** Pasa un título en mayúsculas a oración, con lugares e instituciones. */
export function aTitulo(texto: string | null | undefined): string {
  if (texto === null || texto === undefined) {
    return "";
  }
  const limpio = limpiarTitulo(texto);
  if (limpio === "") {
    return "";
  }
  const protegido = protegerCodigos(limpio);
  let actual = protegido.texto.toLocaleLowerCase("es-GT");
  for (const marca of MARCAS) {
    actual = actual.replace(clonar(marca.patron), marca.token);
  }
  actual = capitalizarOraciones(actual);
  for (const marca of MARCAS) {
    actual = actual.replaceAll(marca.token, marca.texto);
  }
  actual = aplicarFrases(actual);
  return restaurarCodigos(actual, protegido.codigos);
}

/** Palabras que van en minúscula dentro de un nombre propio. */
const PARTICULAS = new Set([
  "a",
  "al",
  "con",
  "de",
  "del",
  "e",
  "el",
  "en",
  "la",
  "las",
  "los",
  "o",
  "para",
  "por",
  "sin",
  "u",
  "y",
]);

const ROMANOS = /^(?:ii|iii|iv|vi|vii|viii|ix|xi|xii)$/u;

/**
 * v6.2: nombre de entidad o unidad como lo escribe la gente: «Hospital
 * General San Juan de Dios», «Municipalidad de San José El Rodeo», «DMP
 * Guanagazapa». Mayúscula en cada palabra salvo artículos y preposiciones;
 * palabras sin vocales («DMP») y romanos en mayúsculas; la sigla final entre
 * guiones («-IGSS-») se quita si el nombre ya dice qué es. Instituciones,
 * departamentos y municipios conocidos llevan sus tildes (lugares.ts).
 */
export function aNombre(texto: string | null | undefined): string {
  if (texto === null || texto === undefined) {
    return "";
  }
  let limpio = limpiarTitulo(texto);
  const sigla = /\s*-\s*\p{L}{2,8}\s*-\s*$/u.exec(limpio);
  if (sigla !== null) {
    const resto = limpio.slice(0, sigla.index).trim();
    if (resto.split(/\s+/u).length >= 3) {
      limpio = resto;
    }
  }
  if (limpio === "") {
    return "";
  }
  const protegido = protegerCodigos(limpio);
  let actual = protegido.texto
    .toLocaleLowerCase("es-GT")
    .split(" ")
    .map((palabra, i) => aPalabraDeNombre(palabra, i === 0))
    .join(" ");
  for (const marca of MARCAS) {
    actual = actual.replace(
      new RegExp(marca.patron.source, "giu"),
      marca.token,
    );
  }
  for (const marca of MARCAS) {
    actual = actual.replaceAll(marca.token, marca.texto);
  }
  actual = aplicarFrases(actual);
  return restaurarCodigos(actual, protegido.codigos);
}

function aPalabraDeNombre(palabra: string, primera: boolean): string {
  if (palabra.includes(HUECO)) {
    return palabra;
  }
  // «sacatepéquez-guatemala» y «-renap-»: cada parte por separado.
  return palabra
    .split("-")
    .map((parte) => {
      const match = /^(\P{L}*)(\p{L}+)(.*)$/u.exec(parte);
      if (match === null) {
        return parte;
      }
      const [, antes = "", crudo = "", despues = ""] = match;
      // «direccion», «comision»: en singular, -ción y -sión llevan tilde.
      const nucleo = crudo.replace(/([cs])ion$/u, "$1ión");
      if (!primera && antes === "" && PARTICULAS.has(nucleo)) {
        return parte;
      }
      if (
        ROMANOS.test(nucleo) ||
        (nucleo.length >= 2 &&
          nucleo.length <= 5 &&
          !despues.startsWith(".") &&
          !/[aeiouáéíóúü]/u.test(nucleo))
      ) {
        return `${antes}${nucleo.toLocaleUpperCase("es-GT")}${despues}`;
      }
      return `${antes}${nucleo.charAt(0).toLocaleUpperCase("es-GT")}${nucleo.slice(1)}${despues}`;
    })
    .join("-");
}

/**
 * Proveedor de Guatecompras: «APELLIDO,APELLIDO,,NOMBRE,NOMBRE».
 * Se parten las comas, se botan los vacíos y cada parte pasa por aTitulo.
 * Una sociedad («…, SOCIEDAD ANÓNIMA») conserva la coma, y siglas cortas con
 * «&» («A&C») quedan en mayúsculas.
 */
export function aProveedor(texto: string | null | undefined): string {
  if (texto === null || texto === undefined || texto.trim() === "") {
    return "";
  }
  return siglasConY(aPersonaOSociedad(texto));
}

/**
 * v6.2, para la web: el proveedor como nombre propio («Sagar Inversiones,
 * Sociedad Anónima»). La API y el CSV siguen con aProveedor.
 */
export function aProveedorNombre(texto: string | null | undefined): string {
  if (texto === null || texto === undefined || texto.trim() === "") {
    return "";
  }
  return siglasConY(aPersonaOSociedad(texto, aNombre, true));
}

function aPersonaOSociedad(
  texto: string,
  formato: (parte: string) => string = aTitulo,
  sinComa = false,
): string {
  const sociedad = (
    sinComa
      ? /,?\s*sociedad\s+an[oó]nima\.?\s*$/iu
      : /,\s*sociedad\s+an[oó]nima\.?\s*$/iu
  ).exec(texto);
  if (sociedad !== null && sociedad.index > 0) {
    return `${formato(texto.slice(0, sociedad.index))}, Sociedad Anónima`;
  }
  if (!texto.includes(",")) {
    return formato(texto);
  }
  return texto
    .split(",")
    .map((parte) => formato(parte))
    .filter((parte) => parte !== "")
    .join(" ");
}

function siglasConY(texto: string): string {
  return texto.replace(/(?<!\p{L})\p{L}{1,3}&\p{L}{1,3}(?!\p{L})/gu, (sigla) =>
    sigla.toLocaleUpperCase("es-GT"),
  );
}

/** Palabras de un nombre para compararlo: sin tildes ni mayúsculas, de 3 letras o más. */
const palabrasDeNombre = (nombre: string) =>
  sinTilde(nombre.toLocaleLowerCase("es-GT"))
    .split(/[^\p{L}\p{N}]+/u)
    .filter((p) => p.length > 2);

/**
 * La unidad arriba y la entidad abajo. Si un nombre ya dice el otro, va solo
 * el más completo: «Municipalidad» es la unidad de «Municipalidad de San
 * Cristóbal Cucho, San Marcos», y «Municipalidad de Sipacapa», la de
 * «Municipalidad de Sipacapa, San Marcos». La usan la web y el correo.
 */
export function unidadYEntidad(
  unidadPublicada: string | null,
  entidadPublicada: string | null,
): { arriba: string; abajo: string | null } {
  const unidad = aNombre(unidadPublicada);
  const entidad = aNombre(entidadPublicada);
  if (unidad === "" || entidad === "") {
    return { arriba: unidad || entidad, abajo: null };
  }
  const deUnidad = palabrasDeNombre(unidad);
  // Sin el departamento ni la sigla del final: «…, San Marcos», «… -IGSS-».
  const deEntidad = palabrasDeNombre(entidad.split(/,| -/u)[0] ?? "");
  if (deUnidad.length > 0 && deUnidad.every((p, i) => p === deEntidad[i])) {
    return { arriba: entidad, abajo: null };
  }
  if (deEntidad.length > 0 && deEntidad.every((p) => deUnidad.includes(p))) {
    return { arriba: unidad, abajo: null };
  }
  return { arriba: unidad, abajo: entidad };
}

/** No repite el departamento si el nombre del comprador ya lo trae. */
export function conDepartamento(
  comprador: string,
  departamento: string,
): string {
  if (departamento === "No publicado") {
    return comprador;
  }
  const plano = sinTilde(comprador.toLocaleLowerCase("es-GT"));
  const depto = sinTilde(departamento.toLocaleLowerCase("es-GT"));
  if (plano.includes(depto)) {
    return comprador;
  }
  return `${comprador}, ${departamento}`;
}

/** Departamento como «Guatemala» o «Baja Verapaz», no en mayúsculas. */
export function aDepartamento(texto: string | null | undefined): string {
  if (texto === null || texto === undefined || texto.trim() === "") {
    return "No publicado";
  }
  const oficial = DEPARTAMENTO_POR_PLANO.get(planoDe(texto.trim()));
  return oficial ?? aTitulo(texto);
}

function aplicarFrases(texto: string): string {
  let actual = texto;
  for (const frase of frases()) {
    frase.regex.lastIndex = 0;
    actual = actual.replace(frase.regex, frase.texto);
  }
  return actual;
}

function frases(): Frase[] {
  if (frasesCache !== undefined) {
    return frasesCache;
  }
  const vistos = new Set<string>();
  const entradas: { plano: string; texto: string }[] = [];
  for (const texto of [...INSTITUCIONES, ...DEPARTAMENTOS, ...MUNICIPIOS]) {
    const plano = planoDe(texto);
    if (vistos.has(plano)) {
      continue;
    }
    vistos.add(plano);
    entradas.push({ plano, texto });
  }
  entradas.sort((a, b) => b.plano.length - a.plano.length);
  frasesCache = entradas.map((entrada) => ({
    regex: regexFrase(entrada.plano),
    texto: entrada.texto,
  }));
  return frasesCache;
}

function regexFrase(plano: string): RegExp {
  let cuerpo = "";
  for (const char of plano) {
    cuerpo += VOCAL[char] ?? escapar(char);
  }
  return new RegExp(`(?<!\\p{L})${cuerpo}(?!\\p{L})`, "giu");
}

interface Proteccion {
  texto: string;
  codigos: string[];
}

/** Aparta palabras con dígitos o «/» para devolverlas tal cual. */
function protegerCodigos(texto: string): Proteccion {
  const codigos: string[] = [];
  const protegido = texto.replace(/\S+/gu, (token) => {
    if (
      esOrdinalToken(token) ||
      !/[\d/]/u.test(token) ||
      /^[\d.,]+$/u.test(token)
    ) {
      return token;
    }
    const { nucleo, post } = separarCierre(token);
    codigos.push(nucleo);
    return `${HUECO}${codigos.length - 1}${HUECO}${post}`;
  });
  return { texto: protegido, codigos };
}

/** .!? abren la oración siguiente; ,;: solo salen del código. */
function separarCierre(token: string): { nucleo: string; post: string } {
  const match = /^(.*?)([.!?,;:]+)$/u.exec(token);
  const nucleo = match?.[1];
  const post = match?.[2];
  if (nucleo === undefined || nucleo === "" || post === undefined) {
    return { nucleo: token, post: "" };
  }
  return { nucleo, post };
}

function esOrdinalToken(token: string): boolean {
  return /^\d+(?:er|do|to|ro|ra|da|ta|os|as)[.!?]*$/iu.test(token);
}

function restaurarCodigos(texto: string, codigos: readonly string[]): string {
  const regex = new RegExp(`${HUECO}(\\d+)${HUECO}`, "gu");
  return texto.replace(regex, (coincidencia, id: string) => {
    const codigo = codigos[Number(id)];
    return codigo ?? coincidencia;
  });
}

function planoDe(texto: string): string {
  return sinTilde(texto.toLocaleLowerCase("es-GT"));
}

function sinTilde(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "");
}

function clonar(base: RegExp): RegExp {
  return new RegExp(base.source, base.flags);
}

function escapar(texto: string): string {
  return texto.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
}

function capitalizarOraciones(texto: string): string {
  let inicio = true;
  let enCodigo = false;
  let salida = "";
  for (const char of texto) {
    if (char === HUECO) {
      enCodigo = !enCodigo;
      salida += char;
      continue;
    }
    if (enCodigo) {
      salida += char;
      continue;
    }
    if (inicio && letra(char)) {
      salida += char.toLocaleUpperCase("es-GT");
      inicio = false;
      continue;
    }
    salida += char;
    if (char === "." || char === "!" || char === "?") {
      inicio = true;
      continue;
    }
    if (inicio && !espacioOApertura(char)) {
      inicio = false;
    }
  }
  return salida;
}

function letra(char: string): boolean {
  return /\p{L}/u.test(char);
}

function espacioOApertura(char: string): boolean {
  return /[\s¿¡«»"'“”]/u.test(char);
}

/** «Compra directa con oferta electrónica», sin el artículo de la ley. */
export function modalidadSinArticulo(modalidad: string | null): string {
  return (
    aTitulo(modalidad?.replace(/\s*\(.*$/su, "")) || "Modalidad no publicada"
  );
}
