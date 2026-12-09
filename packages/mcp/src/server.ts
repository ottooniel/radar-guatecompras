import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { leerBase } from "./base.js";
import { MENSAJE_RED, crearCliente, type OpcionesCliente } from "./cliente.js";
import {
  arregloSugerencias,
  respuestaAnalisis,
  respuestaCercanas,
  respuestaFicha,
  respuestaOportunidad,
  respuestaOportunidades,
} from "./esquemas.js";
import {
  textoAnalisis,
  textoCercanas,
  textoFicha,
  textoOportunidad,
  textoOportunidades,
  textoSugerencias,
} from "./texto.js";
import { identificadorProveedor } from "./nit.js";
import { versionPaquete } from "./version.js";

const INSTRUCCIONES = [
  "Cita siempre el NOG y su enlace.",
  "No presentes los indicadores como acusaciones: describen datos publicados.",
  "Adjudicado no es pagado, y Radar no lee los PDF de Guatecompras.",
  "Cubre los meses cargados en Radar, no todo el histórico.",
].join(" ");

const ANOTACIONES = { readOnlyHint: true, openWorldHint: true };

const nog = z
  .string()
  .regex(/^[1-9]\d{0,17}$/)
  .describe("NOG, solo dígitos, sin el prefijo GT-NOG-.");

const pagina = (max: number) =>
  z
    .number()
    .int()
    .min(1)
    .max(max)
    .optional()
    .describe(`Página, de 1 a ${max}. Si falta, es 1.`);

/**
 * Servidor MCP. Solo llama a la API pública: no abre base de datos ni usa
 * un modelo propio.
 */
export function crearServidor(opciones: OpcionesCliente = {}): McpServer {
  const cliente = crearCliente(opciones);
  const origen = origenDe(opciones.base ?? process.env.RADAR_URL);
  const servidor = new McpServer(
    {
      name: "radar-guatecompras",
      version: opciones.version ?? versionPaquete(),
    },
    { instructions: INSTRUCCIONES },
  );

  servidor.registerTool(
    "buscar_oportunidades",
    {
      title: "Compras abiertas",
      description:
        "Compras abiertas para ofertar, por palabras, exclusiones y departamentos. Úsala para «¿qué compras abiertas de insumos hay en Quetzaltenango?» y para el plazo habitual de esa unidad. No sirve para compras ya adjudicadas: eso es explorar_compras.",
      annotations: ANOTACIONES,
      inputSchema: {
        q: z
          .string()
          .optional()
          .describe("Palabras del producto o servicio. Basta una."),
        excluir: z
          .string()
          .optional()
          .describe("Palabras que la compra no debe contener."),
        departamento: z
          .array(z.string())
          .optional()
          .describe("Departamentos, como Quetzaltenango. Se puede repetir."),
        vista: z
          .enum(["nuevas", "todas"])
          .optional()
          .describe(
            "nuevas: publicadas desde las 7:00 del día anterior. todas: la ventana abierta. Con búsqueda, si falta, son las nuevas.",
          ),
        pagina: pagina(1000),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("De 1 a 20. Si falta, son 10."),
      },
      outputSchema: respuestaOportunidades,
    },
    async (args) =>
      correr(async () => {
        const datos = await cliente.consultar(
          "/api/oportunidades",
          args,
          respuestaOportunidades,
        );
        if (!datos.ok) {
          return fallo(datos.mensaje);
        }
        return exito(textoOportunidades(datos.datos), datos.datos);
      }),
  );

  servidor.registerTool(
    "ver_oportunidad",
    {
      title: "Detalle de una compra abierta",
      description:
        "Detalle de una compra abierta: plazo habitual de esa unidad y compras parecidas, con su NOG. Úsala después de buscar_oportunidades. Si el NOG no está abierto, Radar responde que no lo está: usa ver_proceso.",
      annotations: ANOTACIONES,
      inputSchema: { nog },
      outputSchema: respuestaOportunidad,
    },
    async ({ nog: numero }) =>
      correr(async () => {
        const datos = await cliente.consultar(
          `/api/oportunidades/${numero}`,
          {},
          respuestaOportunidad,
        );
        if (!datos.ok) {
          return fallo(datos.mensaje);
        }
        return exito(textoOportunidad(datos.datos), datos.datos);
      }),
  );

  servidor.registerTool(
    "explorar_compras",
    {
      title: "Compras adjudicadas",
      description:
        "Cifras y tabla de compras adjudicadas por entidad, unidad, proveedor, rubro, código IGSS y mes. Úsala para «¿a qué proveedores les compró más el IGSS en noviembre y cuánto tardó en decidir?». pestana procesos lista cada NOG; unidad, proveedor o producto agrupa. Para compras directas que se juntan en pocos días usa compras_cercanas, no esta herramienta.",
      annotations: ANOTACIONES,
      inputSchema: {
        q: z.string().optional().describe("Palabras, como en Explorar."),
        entidad: z
          .string()
          .optional()
          .describe("NIT de la entidad, sin letras. El del IGSS es 2342855."),
        unidad: z
          .string()
          .optional()
          .describe("Código GCUC de la unidad, como 52-154."),
        modalidad: z.string().optional().describe("Texto de la modalidad."),
        rubro: z
          .string()
          .optional()
          .describe(
            "Rubro aproximado, deducido del UNSPSC. No es la categoría oficial.",
          ),
        departamento: z.string().optional().describe("Un departamento."),
        proveedor: z
          .string()
          .optional()
          .describe(
            "Identificador del proveedor. Un NIT suelto (735442 o 735442-K) se convierte en GT-NIT-….",
          ),
        codigo_igss: z
          .string()
          .optional()
          .describe("Código de producto del IGSS, solo dígitos, como 10578."),
        desde: z.string().optional().describe("Mes de publicación, AAAA-MM."),
        hasta: z.string().optional().describe("Mes de publicación, AAAA-MM."),
        pestana: z
          .enum(["procesos", "unidad", "proveedor", "producto"])
          .optional()
          .describe(
            "procesos lista cada NOG. unidad, proveedor o producto agrupan. Si falta, son procesos.",
          ),
        pagina: pagina(50),
      },
      outputSchema: respuestaAnalisis,
    },
    async (args) =>
      correr(async () => {
        const datos = await cliente.consultar(
          "/api/analisis",
          { ...args, proveedor: nitDe(args.proveedor) },
          respuestaAnalisis,
        );
        if (!datos.ok) {
          return fallo(datos.mensaje);
        }
        return exito(textoAnalisis(datos.datos), datos.datos);
      }),
  );

  servidor.registerTool(
    "ver_proceso",
    {
      title: "Ficha de un NOG",
      description:
        "Ficha completa de cualquier NOG, abierto o adjudicado: fechas, ofertas, adjudicaciones y proveedores. Úsala cuando ya tienes el NOG. Si está vigente, el cierre de ofertas no viene en los datos abiertos.",
      annotations: ANOTACIONES,
      inputSchema: { nog },
      outputSchema: respuestaFicha,
    },
    async ({ nog: numero }) =>
      correr(async () => {
        const datos = await cliente.consultar(
          `/api/tenders/${numero}`,
          {},
          respuestaFicha,
        );
        if (!datos.ok) {
          return fallo(datos.mensaje);
        }
        return exito(textoFicha(datos.datos, origen), datos.datos);
      }),
  );

  servidor.registerTool(
    "compras_cercanas",
    {
      title: "Compras cercanas",
      description:
        "Compras directas de la misma unidad al mismo proveedor en pocos días que juntas pasan el límite de la compra directa. Úsala para «¿hay compras directas cercanas que sumen más de Q90,000?». Es un indicador: describe datos publicados y no es una acusación. Con nog, los grupos de ese NOG.",
      annotations: ANOTACIONES,
      inputSchema: {
        nog: nog
          .optional()
          .describe("Si lo mandas, solo los grupos de ese NOG."),
        q: z.string().optional(),
        entidad: z.string().optional().describe("NIT de la entidad."),
        unidad: z.string().optional().describe("GCUC de la unidad."),
        modalidad: z.string().optional(),
        rubro: z.string().optional(),
        departamento: z.string().optional(),
        proveedor: z
          .string()
          .optional()
          .describe(
            "Identificador del proveedor. Un NIT suelto (735442 o 735442-K) se convierte en GT-NIT-….",
          ),
        codigo_igss: z.string().optional(),
        desde: z.string().optional().describe("Mes AAAA-MM."),
        hasta: z.string().optional().describe("Mes AAAA-MM."),
        ventana: z
          .union([z.literal(0), z.literal(7)])
          .optional()
          .describe(
            "0: el mismo día. 7: hasta 7 días entre una compra y la anterior. Si falta, es 0.",
          ),
        pagina: pagina(50),
      },
      outputSchema: respuestaCercanas,
    },
    async (args) =>
      correr(async () => {
        const datos = await cliente.consultar(
          "/api/compras-cercanas",
          { ...args, proveedor: nitDe(args.proveedor) },
          respuestaCercanas,
        );
        if (!datos.ok) {
          return fallo(datos.mensaje);
        }
        return exito(textoCercanas(datos.datos, origen), datos.datos);
      }),
  );

  servidor.registerTool(
    "buscar_entidad_o_proveedor",
    {
      title: "Buscar entidad, unidad o proveedor",
      description:
        "Convierte un nombre («IGSS», «Farmacia X») en el NIT o el código que piden los filtros. Úsala antes de explorar_compras o compras_cercanas cuando solo tienes el nombre, no el NIT.",
      annotations: ANOTACIONES,
      inputSchema: {
        campo: z
          .enum(["entidad", "unidad", "proveedor"])
          .describe("Qué lista consultar."),
        q: z.string().describe("Parte del nombre, como IGSS."),
      },
      outputSchema: z.object({
        sugerencias: z.array(
          z.object({ valor: z.string(), nombre: z.string() }),
        ),
      }),
    },
    async ({ campo, q }) =>
      correr(async () => {
        const lista = await cliente.consultar(
          "/analisis/sugerencias",
          { campo, q },
          arregloSugerencias,
        );
        if (!lista.ok) {
          return fallo(lista.mensaje);
        }
        const datos = { sugerencias: lista.datos };
        return exito(textoSugerencias(datos, q), datos);
      }),
  );

  return servidor;
}

function nitDe(valor: string | undefined): string | undefined {
  return valor === undefined ? undefined : identificadorProveedor(valor);
}

function origenDe(valor: string | undefined): string {
  const base = leerBase(valor);
  if ("error" in base) {
    return "https://radar-guatecompras.vercel.app";
  }
  return base.origin;
}

function exito(texto: string, datos: object): CallToolResult {
  return {
    content: [{ type: "text", text: texto }],
    structuredContent: datos as Record<string, unknown>,
  };
}

function fallo(mensaje: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: mensaje }] };
}

async function correr(
  trabajo: () => Promise<CallToolResult>,
): Promise<CallToolResult> {
  try {
    return await trabajo();
  } catch {
    return fallo(MENSAJE_RED);
  }
}
