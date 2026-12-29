import { z } from "zod";
import { recortar } from "./formato";
import { DEPARTAMENTOS } from "./lugares";
import { VALORES_MODALIDAD, type ValorModalidad } from "./modalidades";

export const TAMANO_PAGINA = 20;
export const MAX_LARGO_BUSQUEDA = 200;
export const LIMITE_API_MAX = 50;

const CLAVES = [
  "q",
  "departamento",
  "estado",
  "modalidad",
  "categoria",
  "desde",
  "hasta",
  "adjudicacion",
  "pagina",
  "limit",
] as const;

export interface BusquedaValida {
  q: string | null;
  departamento: string | null;
  estado: string | null;
  modalidad: string | null;
  categoria: string | null;
  desde: string | null;
  hasta: string | null;
  soloAdjudicacion: boolean;
  pagina: number;
  limit: number;
}

export type ResultadoParametros =
  { ok: true; busqueda: BusquedaValida } | { ok: false; error: string };

// Postgres no acepta el carácter nulo en texto: mismo mensaje que la bandeja.
const libre = (max: number, campo: string) =>
  z
    .string()
    .max(max)
    .refine((valor) => !valor.includes("\0"), `Revisa ${campo}`)
    .optional();

const esquema = z
  .object({
    q: libre(200, "la búsqueda"),
    departamento: libre(120, "el departamento"),
    estado: libre(160, "el estado"),
    modalidad: libre(200, "la modalidad"),
    categoria: libre(80, "la categoría"),
    desde: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(fechaValida)
      .optional(),
    hasta: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(fechaValida)
      .optional(),
    adjudicacion: z.literal("1").optional(),
    pagina: z.coerce.number().int().min(1).max(1000),
    limit: z.coerce.number().int().min(1).max(LIMITE_API_MAX).optional(),
  })
  .superRefine((valor, ctx) => {
    if (
      valor.desde !== undefined &&
      valor.hasta !== undefined &&
      valor.desde > valor.hasta
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["desde"],
        message: "La fecha desde no puede ser posterior a hasta",
      });
    }
  });

export function leerBusqueda(
  search: URLSearchParams,
  modo: "pagina" | "api",
): ResultadoParametros {
  const tomados = tomarParametros(search);
  if (!tomados.ok) {
    return tomados;
  }
  const valores = { ...tomados.valores };
  if (modo === "pagina") {
    delete valores.limit;
  }
  if (valores.pagina === undefined) {
    valores.pagina = "1";
  }
  const parsed = esquema.safeParse(valores);
  if (!parsed.success) {
    return { ok: false, error: mensajesZod(parsed.error) };
  }
  const datos = parsed.data;
  return {
    ok: true,
    busqueda: {
      q: datos.q ?? null,
      departamento: datos.departamento ?? null,
      estado: datos.estado ?? null,
      modalidad: datos.modalidad ?? null,
      categoria: datos.categoria ?? null,
      desde: datos.desde ?? null,
      hasta: datos.hasta ?? null,
      soloAdjudicacion: datos.adjudicacion === "1",
      pagina: datos.pagina,
      limit: limiteDe(modo, datos.limit),
    },
  };
}

export function leerNog(
  nog: string,
): { ok: true; nog: string } | { ok: false; error: string } {
  if (!/^[1-9]\d{0,17}$/.test(nog)) {
    return { ok: false, error: "El NOG debe ser un entero positivo" };
  }
  return { ok: true, nog };
}

function limiteDe(modo: "pagina" | "api", valor: number | undefined): number {
  switch (modo) {
    case "pagina":
      return TAMANO_PAGINA;
    case "api":
      return valor ?? TAMANO_PAGINA;
    default: {
      const agotado: never = modo;
      throw new Error(`Modo no contemplado: ${String(agotado)}`);
    }
  }
}

function tomarParametros(
  search: URLSearchParams,
):
  { ok: true; valores: Record<string, string> } | { ok: false; error: string } {
  const valores: Record<string, string> = {};
  for (const clave of CLAVES) {
    const todos = search.getAll(clave);
    if (todos.length > 1) {
      return { ok: false, error: `El parámetro ${clave} va una sola vez` };
    }
    const unico = todos[0];
    if (unico === undefined) {
      continue;
    }
    const limpio = unico.trim();
    if (limpio === "") {
      continue;
    }
    valores[clave] = limpio;
  }
  return { ok: true, valores };
}

function mensajesZod(error: z.ZodError): string {
  const mensajes = error.issues.map((issue) => {
    const campo = issue.path[0];
    if (
      issue.code === "custom" &&
      (issue.message.startsWith("La fecha desde") ||
        issue.message.startsWith("Revisa "))
    ) {
      return issue.message;
    }
    switch (campo) {
      case "limit":
        return "limit debe ser un entero entre 1 y 50";
      case "pagina":
        return "pagina debe ser un entero entre 1 y 1000";
      case "q":
        return "q admite hasta 200 caracteres";
      case "departamento":
        return "departamento admite hasta 120 caracteres";
      case "estado":
        return "estado admite hasta 160 caracteres";
      case "modalidad":
        return "modalidad admite hasta 200 caracteres";
      case "categoria":
        return "categoria admite hasta 80 caracteres";
      case "desde":
      case "hasta":
        return `${String(campo)} debe ser una fecha real en formato AAAA-MM-DD`;
      case "adjudicacion":
        return "adjudicacion debe ser 1";
      default:
        return "Revisa los parámetros de búsqueda";
    }
  });
  return [...new Set(mensajes)].join(". ");
}

function fechaValida(valor: string): boolean {
  const partes = valor.split("-");
  if (partes.length !== 3) {
    return false;
  }
  const anio = Number(partes[0]);
  const mes = Number(partes[1]);
  const dia = Number(partes[2]);
  if (
    !Number.isInteger(anio) ||
    !Number.isInteger(mes) ||
    !Number.isInteger(dia)
  ) {
    return false;
  }
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

export const VISTAS_BANDEJA = ["nuevas", "todas", "guardadas"] as const;

export type VistaBandeja = (typeof VISTAS_BANDEJA)[number];

/**
 * v6.2: «Más relevantes» pone primero las compras con la palabra en el
 * título; «Más recientes», solo por fecha; «Cierran pronto», primero la que
 * cierra antes y al final las que no publican cuándo.
 */
export const ORDENES_BANDEJA = ["relevancia", "recientes", "cierre"] as const;

export type OrdenBandeja = (typeof ORDENES_BANDEJA)[number];

export interface BusquedaBandeja {
  q: string | null;
  /** Nombres oficiales, sin repetir. */
  departamentos: string[];
  excluir: string | null;
  /** Valores de categoria_aprox, sin repetir. */
  rubros: string[];
  /** GCUC de unidades compradoras, sin repetir. */
  unidades: string[];
  /** Sin repetir. Vacío = todas. */
  modalidades: ValorModalidad[];
  vista: VistaBandeja;
  orden: OrdenBandeja;
  /** NOG guardados en el navegador; solo con vista=guardadas. */
  nogs: string[];
  /** v4.2: NOG de un grupo de casi iguales («Ver las N»). */
  grupo: string | null;
  pagina: number;
}

export type ResultadoBandeja =
  { ok: true; busqueda: BusquedaBandeja } | { ok: false; error: string };

/** Cuántas compras se pueden guardar: caben en la URL de «Guardadas». */
export const MAX_GUARDADAS = 100;

/**
 * Los errores de la bandeja se muestran a quien abrió el enlace: en palabras
 * de la página, sin nombres de parámetros.
 */
function palabrasDe(campo: string) {
  return (
    z
      .string()
      .max(
        MAX_LARGO_BUSQUEDA,
        `${mayuscula(campo)} admite hasta ${MAX_LARGO_BUSQUEDA} caracteres`,
      )
      // Postgres no acepta el carácter nulo en texto.
      .refine((valor) => !valor.includes("\0"), `Revisa ${campo}`)
      .nullable()
  );
}

export const MAX_RUBROS = 10;
export const MAX_UNIDADES = 10;

function lista(max: number, largo: number, campo: string, plural: string) {
  return z
    .array(
      z
        .string()
        .max(largo, `Revisa ${campo}`)
        .refine((valor) => !valor.includes("\0"), `Revisa ${campo}`),
    )
    .max(max, `Se pueden elegir hasta ${max} ${plural}`);
}

const PAGINA_INVALIDA = "La página va de la 1 a la 1000";

const NOMBRES_BANDEJA: Record<string, string> = {
  q: "la búsqueda",
  excluir: "lo que excluyes",
  vista: "la pestaña",
  orden: "el orden",
  nog: "las guardadas",
  grupo: "el grupo",
  pagina: "la página",
};

const esquemaBandeja = z.object({
  q: palabrasDe("la búsqueda"),
  excluir: palabrasDe("lo que excluyes"),
  departamentos: z
    .array(
      z.string().transform((valor, ctx) => {
        const oficial = DEPARTAMENTOS.find((d) => plano(d) === plano(valor));
        if (oficial === undefined) {
          ctx.addIssue({
            code: "custom",
            message: `El departamento “${recortar(valor)}” no es uno de los 22`,
          });
          return z.NEVER;
        }
        return oficial;
      }),
    )
    .max(22, "Se pueden elegir hasta 22 departamentos"),
  rubros: lista(MAX_RUBROS, 80, "el rubro", "rubros"),
  unidades: lista(MAX_UNIDADES, 40, "la unidad compradora", "unidades"),
  modalidades: z.array(
    z.enum(VALORES_MODALIDAD, {
      error: (issue) =>
        `La modalidad “${recortar(String(issue.input))}” no existe`,
    }),
  ),
  vista: z.enum(VISTAS_BANDEJA, {
    error: (issue) => `La pestaña “${recortar(String(issue.input))}” no existe`,
  }),
  orden: z.enum(ORDENES_BANDEJA, {
    error: (issue) => `El orden “${recortar(String(issue.input))}” no existe`,
  }),
  nogs: z
    .array(z.string().regex(/^[1-9]\d{0,17}$/, "Revisa los NOG guardados"))
    .max(MAX_GUARDADAS, `Se pueden ver hasta ${MAX_GUARDADAS} guardadas`),
  grupo: z
    .string()
    .regex(/^[1-9]\d{0,17}$/, "Revisa el grupo de compras casi iguales")
    .nullable(),
  pagina: z.coerce
    .number({ error: PAGINA_INVALIDA })
    .int(PAGINA_INVALIDA)
    .min(1, PAGINA_INVALIDA)
    .max(1000, PAGINA_INVALIDA),
});

/**
 * Parámetros de /oportunidades. `departamento` y `modalidad` se pueden repetir. Sin búsqueda,
 * la vista por defecto es «todas»; con búsqueda, «nuevas», salvo que se pida
 * otra (v6.2: la bandeja abre siempre en «Abiertos»; la API sigue igual). El
 * orden por defecto es «relevancia».
 */
export function leerBandeja(
  search: URLSearchParams,
  vistaConBusqueda: VistaBandeja = "nuevas",
): ResultadoBandeja {
  for (const [clave, nombre] of Object.entries(NOMBRES_BANDEJA)) {
    if (search.getAll(clave).length > 1) {
      return { ok: false, error: `El enlace trae dos veces ${nombre}` };
    }
  }
  const uno = (clave: string) => search.get(clave)?.trim() || null;
  const q = uno("q");
  const excluir = uno("excluir");
  const varios = (clave: string) =>
    search
      .getAll(clave)
      .map((valor) => valor.trim())
      .filter((valor) => valor !== "");
  const departamentos = varios("departamento");
  const rubros = [...new Set(varios("rubro"))];
  const unidades = [...new Set(varios("unidad"))];
  const modalidades = [...new Set(varios("modalidad"))];
  const conBusqueda =
    q !== null ||
    excluir !== null ||
    departamentos.length +
      rubros.length +
      unidades.length +
      modalidades.length >
      0;
  const parsed = esquemaBandeja.safeParse({
    q,
    excluir,
    departamentos,
    rubros,
    unidades,
    modalidades,
    vista: uno("vista") ?? (conBusqueda ? vistaConBusqueda : "todas"),
    orden: uno("orden") ?? "relevancia",
    nogs: uno("nog")?.split(",") ?? [],
    grupo: uno("grupo"),
    pagina: uno("pagina") ?? "1",
  });
  if (!parsed.success) {
    const mensajes = parsed.error.issues.map((issue) => issue.message);
    return { ok: false, error: [...new Set(mensajes)].join(". ") };
  }
  return {
    ok: true,
    busqueda: {
      ...parsed.data,
      departamentos: [...new Set(parsed.data.departamentos)],
    },
  };
}

function mayuscula(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase("es") + texto.slice(1);
}

function plano(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("es-GT");
}
