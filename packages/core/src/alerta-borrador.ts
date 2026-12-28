/**
 * Lo que la persona escribe al crear una alerta. Sin base ni módulos de Node:
 * lo usan también los componentes del navegador.
 */
import { z } from "zod";
import { DEPARTAMENTOS } from "./lugares";
import { incluyeCompraDirecta, MODALIDADES_ABIERTAS } from "./modalidades";
import { MAX_LARGO_BUSQUEDA, MAX_RUBROS, MAX_UNIDADES } from "./parametros";

export const FRECUENCIAS = ["diaria", "semanal"] as const;
export type Frecuencia = (typeof FRECUENCIAS)[number];
export const MAX_DESTINATARIOS = 5;
/** Lo que se promete según la frecuencia: paso 3, bandeja y correo. */
export const PROMESAS: Record<Frecuencia, string> = {
  diaria:
    "Cada mañana te mandamos las compras abiertas que todavía no te habíamos enviado, solo si hay.",
  semanal: "Cada lunes te mandamos las compras publicadas en la semana.",
};
export const MAX_PALABRAS = 20;
export const MAX_LARGO_PALABRA = MAX_LARGO_BUSQUEDA;
/** Tope de la caja «¿Qué vendes?». */
export const MAX_TEXTO = 900;
/** Más de esto en 30 días: «La alerta trae demasiado». */
export const DEMASIADAS = 60;

function separarFrases(texto: string): string[] {
  return sinRepetidas(
    texto
      // Deja el espacio para reconocer la «y» en «tipo O y plasma».
      .replace(
        /\s+(?:y\/o|y|e|o|u(?=\s+h?[oó]))(?=\s)/giu,
        (separador: string, posicion: number) => {
          const letra = separador.trim();
          const antes = texto.slice(0, posicion);
          const despues = texto.slice(posicion + separador.length);
          // Distingue «perfil U horizontal» de «perfil u otro producto».
          if (
            /^u$/iu.test(letra) &&
            /\bperfil$/iu.test(antes) &&
            /^\s+(?:horizontal|oblicu[oa])\b/iu.test(despues)
          ) {
            return separador;
          }
          // «tipo o positivo» es una especificación, «tipo o modelo» no.
          if (
            /^o$/iu.test(letra) &&
            /\b(?:tipo|grupo)$/iu.test(antes) &&
            (letra === "O" ||
              /^\s+(?:positivo|negativo)\b/iu.test(despues) ||
              /\bsangre\s+(?:tipo|grupo)$/iu.test(antes))
          ) {
            return separador;
          }
          return ",";
        },
      )
      // Un punto entre dos números no separa: «tubo 2.5 pulgadas».
      .split(/(?:[,;:\n]|(?<!\d)\.|\.(?!\d))+/u)
      .map((parte) =>
        parte
          .replace(/\s+/gu, " ")
          .trim()
          .replace(
            /^(?:(?:y\/o|y|e|o) )?(?:(?:vendo|vendemos|ofrecemos)\b)?/iu,
            "",
          )
          .trim(),
      )
      .filter((parte) => parte !== ""),
  );
}

/**
 * «Vendo: cloro, escobas y bolsas para basura» → frases sueltas, sin repetir.
 * Se cortan por comas, «y», «o», puntuación y saltos de línea.
 *
 * `guardadas` son las frases que ya tenía la alerta: una como «agua y jabón»
 * sigue entera mientras esté escrita igual entre comas.
 */
export function palabrasDeTexto(
  texto: string,
  guardadas: readonly string[] = [],
): string[] {
  const enteras = guardadas
    .filter((frase) => separarFrases(frase).join("|") !== frase)
    .sort((a, b) => b.length - a.length)
    .map((frase) => frase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (enteras.length === 0) {
    return separarFrases(texto);
  }
  // Con un grupo de captura, `split` deja las enteras en los impares.
  const corte = new RegExp(
    `(?<=^\\s*|[,;\\n]\\s*)(${enteras.join("|")})(?=\\s*(?:[,;\\n]|$))`,
    "giu",
  );
  return sinRepetidas(
    texto
      .split(corte)
      .flatMap((parte, i) => (i % 2 === 1 ? [parte] : separarFrases(parte))),
  );
}

export function sinRepetidas(palabras: readonly string[]): string[] {
  const vistas = new Map<string, string>();
  for (const palabra of palabras) {
    const clave = palabra.toLocaleLowerCase("es-GT");
    if (!vistas.has(clave)) {
      vistas.set(clave, palabra);
    }
  }
  return [...vistas.values()];
}

/** «o•••@gmail.com» */
export function enmascarar(email: string): string {
  const arroba = email.lastIndexOf("@");
  return `${email.slice(0, 1)}•••${email.slice(arroba)}`;
}

/** La frase, o sus primeras palabras y «…» si es larga, para reconocerla. */
const comienzo = (texto: string) =>
  texto.length <= 30
    ? texto
    : `${texto.slice(0, 30).replace(/(?<=\S)\s+\S*$/u, "")}…`;

/**
 * Las palabras van en un correo a terceros: sin «:», «/», «.» ni «@», nada de
 * lo que se escriba puede formar un enlace.
 */
const frase = z
  .string()
  .trim()
  .transform((v) => v.normalize("NFC"))
  .pipe(
    z
      .string()
      .min(1)
      .max(MAX_LARGO_PALABRA, {
        error: ({ input }) =>
          `Acorta «${comienzo(String(input))}»: cada producto admite hasta ${MAX_LARGO_PALABRA} caracteres`,
      })
      .regex(/^[\p{L}\p{N} ,'-]+$/u, {
        error: ({ input }) =>
          `Revisa «${comienzo(String(input))}»: usa solo letras, números, espacios, comas, apóstrofos y guiones`,
      }),
  );

const frases = z
  .array(frase)
  .max(MAX_PALABRAS, `Se admiten hasta ${MAX_PALABRAS} palabras`)
  .transform(sinRepetidas);

const textos = (max: number, mensaje: string) =>
  z
    .array(
      z
        .string()
        .min(1)
        .max(80)
        .refine((v) => !v.includes("\0"), mensaje),
    )
    .max(max, mensaje)
    .transform((v) => [...new Set(v)]);

const filtros = {
  palabras: frases.refine((v) => v.length > 0, {
    message: "Agrega al menos una palabra de lo que vendes",
  }),
  excluir: frases,
  todoElPais: z.boolean(),
  departamentos: z
    .array(z.enum(DEPARTAMENTOS as unknown as [string, ...string[]]))
    .max(22),
  rubros: textos(MAX_RUBROS, `Elige hasta ${MAX_RUBROS} rubros`),
  unidades: textos(MAX_UNIDADES, `Elige hasta ${MAX_UNIDADES} unidades`),
  modalidades: z
    .array(z.enum(MODALIDADES_ABIERTAS))
    .min(1, "Elige al menos una modalidad"),
};

const conLugar = (
  valor: { todoElPais: boolean; departamentos: string[] },
  ctx: z.RefinementCtx,
) => {
  if (!valor.todoElPais && valor.departamentos.length === 0) {
    ctx.addIssue({
      code: "custom",
      path: ["departamentos"],
      message: "Elige al menos un departamento o «Todo el país»",
    });
  }
};

/** Una compra directa suele cerrar antes de que llegue el resumen del lunes. */
const diariaSiDirecta = (
  valor: { modalidades: string[]; frecuencia: Frecuencia },
  ctx: z.RefinementCtx,
) => {
  if (
    valor.frecuencia === "semanal" &&
    incluyeCompraDirecta(valor.modalidades)
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["frecuencia"],
      message:
        "Las compras directas suelen cerrar en 2 o 3 días: elige el resumen de cada mañana o quita la compra directa",
    });
  }
};

export const esquemaFiltros = z.object(filtros).superRefine(conLugar);

const correo = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z
      .email("Revisa el correo: le falta algo, por ejemplo la @")
      .max(254, "Revisa el correo: es demasiado largo"),
  );

/** Un correo suelto, con la misma regla que al guardar. */
export const correoValido = (texto: string) => correo.safeParse(texto).success;

const correos = z
  .array(correo)
  .max(MAX_DESTINATARIOS, `Se admiten hasta ${MAX_DESTINATARIOS} correos`)
  .refine((v) => new Set(v).size === v.length, "Hay un correo repetido");

const frecuencia = z.enum(FRECUENCIAS);

export const esquemaBorrador = z
  .object({
    ...filtros,
    frecuencia,
    correos: correos.refine((v) => v.length > 0, "Escribe tu correo"),
  })
  .superRefine(conLugar)
  .superRefine(diariaSiDirecta);

/** Al editar, `correos` son solo los que se agregan; `quitar`, los ids. */
export const esquemaCambios = z
  .object({
    ...filtros,
    frecuencia,
    correos,
    quitar: z.array(z.uuid()).max(20),
  })
  .superRefine(conLugar)
  .superRefine(diariaSiDirecta);

export type Filtros = z.output<typeof esquemaFiltros>;
export type BorradorValido = z.output<typeof esquemaBorrador>;
export type CambiosValidos = z.output<typeof esquemaCambios>;
/** Lo que manda el formulario, sin validar. */
export type Formulario = z.input<typeof esquemaCambios>;

export type Campo =
  | "palabras"
  | "excluir"
  | "departamentos"
  | "rubros"
  | "unidades"
  | "modalidades"
  | "correos"
  | "frecuencia";

export type Errores = Partial<Record<Campo, string>>;

/** El primer mensaje de cada campo. */
export function erroresDe(error: z.ZodError): Errores {
  const salida: Errores = {};
  for (const issue of error.issues) {
    const campo = String(issue.path[0]) as Campo;
    salida[campo] ??= issue.message;
  }
  return salida;
}
