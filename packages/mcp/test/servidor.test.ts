import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import {
  MENSAJE_MUCHAS,
  MENSAJE_RED,
  MENSAJE_SIN_ENDPOINT,
  MENSAJE_TIEMPO,
} from "../src/cliente.js";
import {
  respuestaAnalisis,
  respuestaCercanas,
  respuestaFicha,
  respuestaOportunidad,
  respuestaOportunidades,
  respuestaSugerencias,
} from "../src/esquemas.js";
import { leerBase } from "../src/base.js";
import { identificadorProveedor } from "../src/nit.js";
import { crearServidor } from "../src/server.js";
import {
  CIERRE_VIGENTE,
  extremos,
  FUENTE,
  mitad,
  textoAnalisis,
  textoCercanas,
  textoFicha,
  textoOportunidades,
} from "../src/texto.js";

/**
 * Las respuestas en test/respuestas son de la API, no inventadas:
 * producción para /api/tenders, /api/compras-cercanas, /api/search y
 * /analisis/sugerencias; pnpm dev con el fixture para /api/oportunidades
 * y /api/analisis. /api/search no tiene herramienta: el MCP no lo llama.
 */

const DIR = new URL("./respuestas/", import.meta.url);

function jsonDe(nombre: string): string {
  return readFileSync(new URL(nombre, DIR), "utf8");
}

function fetchDe(nombre: string, vistas: URL[] = []): typeof fetch {
  return async (input, init) => {
    const url = input instanceof URL ? input : new URL(String(input));
    vistas.push(url);
    const agente = new Headers(init?.headers).get("user-agent") ?? "";
    if (!agente.startsWith("radar-guatecompras-mcp/")) {
      throw new Error(`User-Agent inesperado: ${agente}`);
    }
    return new Response(jsonDe(nombre), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
}

async function conectar(fetchImpl: typeof fetch, base?: string) {
  const [clienteT, servidorT] = InMemoryTransport.createLinkedPair();
  const servidor = crearServidor({
    fetch: fetchImpl,
    base: base ?? "https://radar-guatecompras.vercel.app",
    version: "0.1.0",
  });
  await servidor.connect(servidorT);
  const cliente = new Client({ name: "prueba", version: "0.0.0" });
  await cliente.connect(clienteT);
  return cliente;
}

function textoDe(resultado: unknown): string {
  if (
    typeof resultado !== "object" ||
    resultado === null ||
    !("content" in resultado)
  ) {
    return "";
  }
  const contenido = resultado.content;
  if (!Array.isArray(contenido)) {
    return "";
  }
  return contenido
    .map((parte) =>
      typeof parte === "object" &&
      parte !== null &&
      "text" in parte &&
      typeof parte.text === "string"
        ? parte.text
        : "",
    )
    .join("\n");
}

const abiertos: Client[] = [];

afterEach(async () => {
  await Promise.all(abiertos.splice(0).map((cliente) => cliente.close()));
});

describe("herramientas", () => {
  it("listTools devuelve las 6 con su esquema", async () => {
    const cliente = await conectar(fetchDe("oportunidades.json"));
    abiertos.push(cliente);
    const { tools } = await cliente.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "buscar_entidad_o_proveedor",
      "buscar_oportunidades",
      "compras_cercanas",
      "explorar_compras",
      "ver_oportunidad",
      "ver_proceso",
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema).toMatchObject({ type: "object" });
      expect(tool.annotations).toMatchObject({
        readOnlyHint: true,
        openWorldHint: true,
      });
      expect(tool.description?.length).toBeGreaterThan(20);
    }
  });

  it("buscar_oportunidades devuelve las compras grabadas", async () => {
    const vistas: URL[] = [];
    const cliente = await conectar(fetchDe("oportunidades.json", vistas));
    abiertos.push(cliente);
    const resultado = await cliente.callTool({
      name: "buscar_oportunidades",
      arguments: { q: "mejoramiento vitamina supervision", limit: 4 },
    });
    expect(resultado.isError).toBeUndefined();
    expect(
      respuestaOportunidades.safeParse(resultado.structuredContent).success,
    ).toBe(true);
    const texto = textoDe(resultado);
    expect(texto).toContain("NOG 29956382");
    expect(texto).toContain(CIERRE_VIGENTE);
    expect(texto).toContain(FUENTE);
    expect(vistas[0]?.pathname).toBe("/api/oportunidades");
  });

  it("ver_oportunidad devuelve el detalle grabado", async () => {
    const cliente = await conectar(fetchDe("oportunidad.json"));
    abiertos.push(cliente);
    const resultado = await cliente.callTool({
      name: "ver_oportunidad",
      arguments: { nog: "29956382" },
    });
    expect(
      respuestaOportunidad.safeParse(resultado.structuredContent).success,
    ).toBe(true);
    expect(textoDe(resultado)).toContain("NOG 29956382");
    expect(textoDe(resultado)).toContain(CIERRE_VIGENTE);
  });

  it("explorar_compras devuelve los procesos grabados", async () => {
    const cliente = await conectar(fetchDe("analisis-procesos.json"));
    abiertos.push(cliente);
    const resultado = await cliente.callTool({
      name: "explorar_compras",
      arguments: {
        entidad: "2342855",
        unidad: "52-154",
        proveedor: "GT-NIT-735442",
        codigo_igss: "10578",
        pestana: "procesos",
      },
    });
    expect(
      respuestaAnalisis.safeParse(resultado.structuredContent).success,
    ).toBe(true);
    const texto = textoDe(resultado);
    expect(texto).toContain("NOG 32132999");
    expect(texto).toContain("Adjudicado no es pagado");
    expect(texto).toContain(FUENTE);
  });

  it("explorar_compras agrupa por proveedor", async () => {
    const cliente = await conectar(fetchDe("analisis-proveedor.json"));
    abiertos.push(cliente);
    const resultado = await cliente.callTool({
      name: "explorar_compras",
      arguments: { pestana: "proveedor" },
    });
    expect(
      respuestaAnalisis.safeParse(resultado.structuredContent).success,
    ).toBe(true);
    expect(textoDe(resultado)).toContain("GT-NIT-735442");
  });

  it("ver_proceso devuelve la ficha de producción", async () => {
    const cliente = await conectar(fetchDe("tender.json"));
    abiertos.push(cliente);
    const resultado = await cliente.callTool({
      name: "ver_proceso",
      arguments: { nog: "32781431" },
    });
    expect(respuestaFicha.safeParse(resultado.structuredContent).success).toBe(
      true,
    );
    expect(textoDe(resultado)).toContain("NOG 32781431");
  });

  it("compras_cercanas devuelve el grupo de producción", async () => {
    const cliente = await conectar(fetchDe("cercanas.json"));
    abiertos.push(cliente);
    const resultado = await cliente.callTool({
      name: "compras_cercanas",
      arguments: { unidad: "52-154", ventana: 0 },
    });
    expect(
      respuestaCercanas.safeParse(resultado.structuredContent).success,
    ).toBe(true);
    const texto = textoDe(resultado);
    expect(texto).toMatch(/NOG \d+/);
    expect(texto).toContain("Adjudicado no es pagado");
  });

  it("buscar_entidad_o_proveedor devuelve el IGSS de producción", async () => {
    const cliente = await conectar(fetchDe("sugerencias.json"));
    abiertos.push(cliente);
    const resultado = await cliente.callTool({
      name: "buscar_entidad_o_proveedor",
      arguments: { campo: "entidad", q: "igss" },
    });
    expect(
      respuestaSugerencias.safeParse(resultado.structuredContent).success,
    ).toBe(true);
    const texto = textoDe(resultado);
    expect(texto).toContain("2342855");
    expect(texto).toContain("No es un NOG");
    expect(texto).toContain(FUENTE);
  });
});

describe("errores", () => {
  async function llamar(fetchImpl: typeof fetch, base?: string) {
    const cliente = await conectar(fetchImpl, base);
    abiertos.push(cliente);
    return cliente.callTool({
      name: "ver_oportunidad",
      arguments: { nog: "29956382" },
    });
  }

  function http(status: number, body: unknown): typeof fetch {
    return async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
  }

  it("400 devuelve el mensaje de la API", async () => {
    const resultado = await llamar(
      http(400, { error: "El límite va de 1 a 20" }),
    );
    expect(resultado.isError).toBe(true);
    expect(textoDe(resultado)).toContain("El límite va de 1 a 20");
  });

  it("404 devuelve el mensaje de la API", async () => {
    const resultado = await llamar(
      http(404, { error: "Ese NOG no es una compra abierta" }),
    );
    expect(resultado.isError).toBe(true);
    expect(textoDe(resultado)).toContain("no es una compra abierta");
  });

  it("429 pide esperar, sin el cuerpo", async () => {
    const resultado = await llamar(http(429, { error: "detalle interno" }));
    expect(resultado.isError).toBe(true);
    expect(textoDe(resultado)).toBe(MENSAJE_MUCHAS);
    expect(textoDe(resultado)).not.toContain("detalle interno");
  });

  it("500 no deja pasar el detalle", async () => {
    const resultado = await llamar(
      http(500, { error: "postgres://radar:secreto@db/radar" }),
    );
    expect(resultado.isError).toBe(true);
    expect(textoDe(resultado)).toBe(MENSAJE_RED);
    expect(textoDe(resultado)).not.toContain("secreto");
  });

  it("el tiempo de espera agotado no lanza", async () => {
    const resultado = await llamar(async () => {
      throw new DOMException("The operation was aborted", "TimeoutError");
    });
    expect(resultado.isError).toBe(true);
    expect(textoDe(resultado)).toBe(MENSAJE_TIEMPO);
  });

  it("un JSON que no cumple el esquema no lanza", async () => {
    const resultado = await llamar(http(200, { nope: true }));
    expect(resultado.isError).toBe(true);
    expect(textoDe(resultado)).toContain("no tiene la forma esperada");
  });

  it("un 404 en HTML dice que el endpoint todavía no está", async () => {
    const resultado = await llamar(
      async () =>
        new Response("<html>not found</html>", {
          status: 404,
          headers: { "content-type": "text/html" },
        }),
    );
    expect(resultado.isError).toBe(true);
    expect(textoDe(resultado)).toBe(MENSAJE_SIN_ENDPOINT);
  });

  it("rechaza un RADAR_URL http que no es localhost", async () => {
    let llamado = false;
    const resultado = await llamar(async () => {
      llamado = true;
      return new Response("{}", { status: 200 });
    }, "http://example.com/radar");
    expect(llamado).toBe(false);
    expect(resultado.isError).toBe(true);
    expect(textoDe(resultado)).toContain("http://localhost");
  });
});

describe("textos y origen local", () => {
  it("una lista vacía de oportunidades lo dice con palabras", () => {
    const datos = respuestaOportunidades.parse(
      JSON.parse(jsonDe("oportunidades.json")),
    );
    const vacia = { ...datos, compras: [], aviso: null };
    const texto = textoOportunidades(vacia);
    expect(texto).toContain("No hay compras abiertas para esa búsqueda.");
    expect(texto).toContain(FUENTE);
  });

  it("la ficha grabada escribe el monto como Q6,600.00", () => {
    const ficha = respuestaFicha.parse(JSON.parse(jsonDe("tender.json")));
    const texto = textoFicha(ficha, "https://radar-guatecompras.vercel.app");
    expect(texto).toContain("Q6,600.00");
    expect(texto).toContain("Q6,525.00");
    expect(texto).not.toContain("6600.00");
  });

  it("sin nombre de proveedor dice Proveedor no publicado", () => {
    const datos = respuestaCercanas.parse(JSON.parse(jsonDe("cercanas.json")));
    if (!("grupos" in datos)) {
      throw new Error("la respuesta grabada no trae grupos");
    }
    const grupo = datos.grupos[0];
    if (grupo === undefined) {
      throw new Error("la respuesta grabada no trae un grupo");
    }
    const sinNombre = {
      ...datos,
      grupos: [{ ...grupo, proveedor: { ...grupo.proveedor, nombre: null } }],
    };
    const texto = textoCercanas(
      sinNombre,
      "https://radar-guatecompras.vercel.app",
    );
    expect(texto).toContain("Proveedor no publicado");
    expect(texto).not.toContain(`· ${grupo.proveedor.nit} ·`);
  });

  it.each([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
  ])("acepta %s", (valor) => {
    expect(leerBase(valor)).toBeInstanceOf(URL);
  });

  it("sigue rechazando otro http", () => {
    expect(leerBase("http://example.com")).toEqual({
      error: expect.stringContaining("127.0.0.1"),
    });
  });

  it("las oportunidades grabadas dicen el plazo y las parecidas", () => {
    const datos = respuestaOportunidades.parse(
      JSON.parse(jsonDe("oportunidades.json")),
    );
    const texto = textoOportunidades(datos);
    expect(texto).toContain("Plazo habitual: sin datos suficientes.");
    expect(texto).toContain(
      "Compras parecidas: ninguna en los meses cargados.",
    );
  });

  it("el análisis grabado trae los días y el monto de Zunil", () => {
    const procesos = respuestaAnalisis.parse(
      JSON.parse(jsonDe("analisis-procesos.json")),
    );
    const textoProcesos = textoAnalisis(procesos);
    expect(textoProcesos).toContain("Q88,972.80");
    expect(textoProcesos).toContain("2 días (mediana)");
    const grupos = respuestaAnalisis.parse(
      JSON.parse(jsonDe("analisis-proveedor.json")),
    );
    expect(textoAnalisis(grupos)).toContain("Q533,836.80");
  });

  it("las compras cercanas grabadas traen la suma", () => {
    const datos = respuestaCercanas.parse(JSON.parse(jsonDe("cercanas.json")));
    const texto = textoCercanas(datos, "https://radar-guatecompras.vercel.app");
    expect(texto).toContain("Q711,782.40");
  });

  it("la ficha grabada baja el título y trae los días", () => {
    const ficha = respuestaFicha.parse(JSON.parse(jsonDe("tender.json")));
    const texto = textoFicha(ficha, "https://radar-guatecompras.vercel.app");
    expect(texto).toContain("Adquisición de jeringas");
    expect(texto).toContain("Días en evaluación: 6 días.");
    expect(texto).not.toContain("ADQUISICIÓN DE JERINGAS");
  });

  it("una sola compra va en singular", () => {
    const datos = respuestaAnalisis.parse(
      JSON.parse(jsonDe("analisis-proveedor.json")),
    );
    const grupo = datos.grupos?.[0];
    if (grupo === undefined) {
      throw new Error("la respuesta grabada no trae un grupo");
    }
    const texto = textoAnalisis({ ...datos, grupos: [{ ...grupo, n: 1 }] });
    expect(texto).toContain("1 compra");
    expect(texto).not.toContain("1 compras");
  });
});

describe("textos para el modelo", () => {
  const IGSS = "Instituto guatemalteco de seguridad social -IGSS-";

  it("cercanas separa la cifra y no repite un rango igual", () => {
    const datos = respuestaCercanas.parse(JSON.parse(jsonDe("cercanas.json")));
    const texto = textoCercanas(datos, "https://radar-guatecompras.vercel.app");
    expect(texto).toContain("8 compras. Suma");
    expect(texto.toLowerCase()).not.toContain("de q88,972.80 a q88,972.80");
    expect(texto).toContain("Todas por Q88,972.80.");
  });

  it("cercanas nombra solo 3 compras por grupo y dice cuántas faltan", () => {
    const datos = respuestaCercanas.parse(JSON.parse(jsonDe("cercanas.json")));
    if (!("grupos" in datos)) {
      throw new Error("la respuesta grabada no trae grupos");
    }
    const texto = textoCercanas(datos, "https://radar-guatecompras.vercel.app");
    const grupo = datos.grupos[0];
    if (grupo === undefined) {
      throw new Error("la respuesta grabada no trae un grupo");
    }
    expect(grupo.compras.length).toBeGreaterThan(3);
    const nombradas = grupo.compras.filter((compra) =>
      texto.includes(`NOG ${compra.nog} ·`),
    );
    expect(nombradas).toHaveLength(3);
    expect(texto).toContain(
      `Se nombran 3 de ${grupo.compras.length} compras de este grupo; las otras ${grupo.compras.length - 3} están en el resultado estructurado.`,
    );
    expect(texto).toContain("Q711,782.40");
  });

  it("los grupos separan la cifra del monto", () => {
    const datos = respuestaAnalisis.parse(
      JSON.parse(jsonDe("analisis-proveedor.json")),
    );
    expect(textoAnalisis(datos)).toContain("6 compras. Monto: Q533,836.80.");
  });

  it("el resumen no escribe «entre 2 días y 2 días»", () => {
    const datos = respuestaAnalisis.parse(
      JSON.parse(jsonDe("analisis-procesos.json")),
    );
    const texto = textoAnalisis(datos);
    expect(texto).toContain("2 días (mediana). La mitad, 2 días.");
    expect(texto).not.toContain("entre 2 días y 2 días");
  });

  it("la entidad de cercanas y de la ficha no va en mayúsculas", () => {
    const cercanas = respuestaCercanas.parse(
      JSON.parse(jsonDe("cercanas.json")),
    );
    const textoC = textoCercanas(
      cercanas,
      "https://radar-guatecompras.vercel.app",
    );
    expect(textoC).toContain(IGSS);
    expect(textoC).not.toContain("INSTITUTO GUATEMALTECO");
    expect(textoC).not.toContain("CENTRO DISTRIBUIDOR");
    const ficha = respuestaFicha.parse(JSON.parse(jsonDe("tender.json")));
    const textoF = textoFicha(ficha, "https://radar-guatecompras.vercel.app");
    expect(textoF).toContain("Ministerio de salud pública");
    expect(textoF).not.toContain("MINISTERIO DE SALUD");
    expect(textoF).not.toContain("CAREMED");
  });

  it("un rango de valores iguales da la frase corta", () => {
    expect(mitad("2 días", "2 días")).toBe("La mitad, 2 días");
    expect(mitad("2 días", "5 días")).toBe("La mitad, entre 2 días y 5 días");
    expect(extremos("Q88,972.80", "Q88,972.80")).toBe("Todas por Q88,972.80");
    expect(extremos("Q1.00", "Q2.00")).toBe("De Q1.00 a Q2.00");
  });
});

describe("NIT del proveedor", () => {
  it.each([
    ["735442", "GT-NIT-735442"],
    ["735442-K", "GT-NIT-735442K"],
    ["735442K", "GT-NIT-735442K"],
    ["GT-NIT-735442", "GT-NIT-735442"],
    ["GT-NIT-0123", "GT-NIT-0123"],
    ["52-154", "52-154"],
  ])("normaliza %s en %s", (entrada, salida) => {
    expect(identificadorProveedor(entrada)).toBe(salida);
  });

  it("explorar_compras convierte un NIT suelto", async () => {
    const vistas: URL[] = [];
    const cliente = await conectar(fetchDe("analisis-proveedor.json", vistas));
    abiertos.push(cliente);
    await cliente.callTool({
      name: "explorar_compras",
      arguments: { proveedor: "735442", pestana: "proveedor" },
    });
    expect(vistas[0]?.searchParams.get("proveedor")).toBe("GT-NIT-735442");
  });

  it("compras_cercanas convierte un NIT con K", async () => {
    const vistas: URL[] = [];
    const cliente = await conectar(fetchDe("cercanas.json", vistas));
    abiertos.push(cliente);
    await cliente.callTool({
      name: "compras_cercanas",
      arguments: { proveedor: "735442-K" },
    });
    expect(vistas[0]?.searchParams.get("proveedor")).toBe("GT-NIT-735442K");
  });
});
