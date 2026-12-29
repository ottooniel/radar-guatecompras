import {
  MAX_LARGO_PALABRA,
  MAX_PALABRAS,
  palabrasDeTexto,
  sinRepetidas,
  type Formulario,
  type Frecuencia,
} from "@radar-guatecompras/core/alerta-borrador";

export const AVISO_SIN_PRODUCTO =
  "Escribe un producto o servicio, por ejemplo «escritorios»";

/** Lo que lleva el formulario, tal como está en la pantalla. */
export interface Valores {
  /** Las que ya son etiqueta. Sin JavaScript van todas en `texto`. */
  palabras: string[];
  texto: string;
  excluir: string[];
  textoExcluir: string;
  todoElPais: boolean;
  departamentos: string[];
  rubros: string[];
  unidades: string[];
  /** Patrones de MODALIDADES. */
  modalidades: string[];
  frecuencia: Frecuencia;
  correos: string[];
}

/** Las palabras que la alerta ya traía: una frase guardada sigue entera. */
export type Guardadas = Pick<Valores, "palabras" | "excluir">;

const SEPARADOR = ", ";
// Sin JavaScript, el campo contiene todas las etiquetas y los separadores.
export const MAX_TEXTO_LISTA =
  MAX_PALABRAS * MAX_LARGO_PALABRA + (MAX_PALABRAS - 1) * SEPARADOR.length;
export const aTexto = (palabras: readonly string[]) => palabras.join(SEPARADOR);

/**
 * «No te avisamos de» se corta solo por comas: «agua y jabón» va entera. La
 * coma de los miles no corta, igual que en lo que vendes: «5,000 mcg».
 */
const porComas = (texto: string) =>
  texto
    .split(/,(?!(?<=\d,)\d{3}(?!\d))/u)
    .map((parte) => parte.trim().replace(/\s+/gu, " "))
    .filter((parte) => parte !== "");

export function palabrasDe(
  campo: keyof Guardadas,
  texto: string,
  guardadas: readonly string[],
): string[] {
  if (texto === aTexto(guardadas)) {
    return [...guardadas];
  }
  return campo === "palabras"
    ? palabrasDeTexto(texto, guardadas)
    : porComas(texto);
}

/**
 * Los campos por su `name`: los lee el servidor cuando el formulario llega sin
 * JavaScript, y el navegador lo que se escribió antes de que cargara.
 */
export function leerValores(datos: FormData): Valores {
  const uno = (campo: string) => String(datos.get(campo) ?? "");
  const varios = (campo: string) => datos.getAll(campo).map(String);
  const correos = varios("correo");
  return {
    palabras: [],
    // El mismo tope del campo: sin JavaScript, el servidor recibe cualquier largo.
    texto: uno("vendo").slice(0, MAX_TEXTO_LISTA),
    excluir: [],
    textoExcluir: uno("excluir"),
    todoElPais: uno("donde") !== "departamentos",
    departamentos: varios("departamento"),
    rubros: varios("rubro"),
    unidades: varios("unidad"),
    modalidades: varios("modalidad"),
    frecuencia: uno("frecuencia") === "semanal" ? "semanal" : "diaria",
    correos: correos.length > 0 ? correos : [""],
  };
}

/** Lo que valida y guarda el servidor. Lo escrito sin agregar también cuenta. */
export function aFormulario(
  v: Valores,
  guardadas: Guardadas,
  quitar: string[] = [],
): Formulario {
  const juntas = (campo: keyof Guardadas, texto: string) =>
    texto.trim() === ""
      ? v[campo]
      : sinRepetidas([
          ...v[campo],
          ...palabrasDe(campo, texto, guardadas[campo]),
        ]);
  return {
    palabras: juntas("palabras", v.texto),
    excluir: juntas("excluir", v.textoExcluir),
    todoElPais: v.todoElPais,
    departamentos: v.departamentos,
    rubros: v.rubros,
    unidades: v.unidades,
    // El esquema rechaza lo que no sea una modalidad.
    modalidades: v.modalidades as Formulario["modalidades"],
    frecuencia: v.frecuencia,
    correos: v.correos.filter((c) => c.trim() !== ""),
    quitar,
  };
}
