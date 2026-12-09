import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { MENSAJE_MUCHAS, MENSAJE_RED, MENSAJE_TIEMPO } from "../src/cliente.js";
import {
  respuestaAnalisis,
  respuestaCercanas,
  respuestaFicha,
  respuestaOportunidad,
  respuestaOportunidades,
  respuestaSugerencias,
} from "../src/esquemas.js";
import { crearServidor } from "../src/server.js";
import { CIERRE_VIGENTE, FUENTE } from "../src/texto.js";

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
