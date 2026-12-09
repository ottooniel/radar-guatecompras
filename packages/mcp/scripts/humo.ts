import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { crearServidor } from "../src/server.js";

/**
 * Una consulta real por herramienta. No corre en CI.
 * RADAR_URL por omisión es producción. Para los endpoints nuevos, antes
 * del deploy: RADAR_URL=http://localhost:3000 pnpm --filter radar-guatecompras-mcp humo
 * ver_oportunidad y ver_proceso toman el NOG de la respuesta anterior, así
 * no dependen de una compra que ya cerró.
 */

const [clienteT, servidorT] = InMemoryTransport.createLinkedPair();
await crearServidor().connect(servidorT);
const cliente = new Client({ name: "humo", version: "0.1.0" });
await cliente.connect(clienteT);

console.log(
  `RADAR_URL=${process.env.RADAR_URL?.trim() || "https://radar-guatecompras.vercel.app"}`,
);

let respondieron = 0;
let fallaron = 0;
let omitidas = 0;

async function probar(
  nombre: string,
  argumentos: Record<string, unknown>,
): Promise<unknown> {
  const inicio = performance.now();
  let resultado: Awaited<ReturnType<typeof cliente.callTool>>;
  try {
    resultado = await cliente.callTool({ name: nombre, arguments: argumentos });
  } catch (error) {
    fallaron++;
    console.log(`\n## ${nombre} ERROR\n${String(error)}`);
    return undefined;
  }
  const ms = Math.round(performance.now() - inicio);
  const error = resultado.isError === true;
  if (error) {
    fallaron++;
  } else {
    respondieron++;
  }
  const contenido = Array.isArray(resultado.content) ? resultado.content : [];
  const texto = contenido
    .map((parte) =>
      typeof parte === "object" &&
      parte !== null &&
      "text" in parte &&
      typeof parte.text === "string"
        ? parte.text
        : "",
    )
    .join("\n");
  const lineas = texto.split("\n");
  console.log(`\n## ${nombre} ${ms} ms ${error ? "ERROR" : "ok"}`);
  console.log(lineas.slice(0, 8).join("\n"));
  if (lineas.length > 8) {
    console.log(`… ${lineas.length - 8} líneas más`);
  }
  return error ? undefined : resultado.structuredContent;
}

function primerNog(datos: unknown, lista: string): string | null {
  if (typeof datos !== "object" || datos === null || !(lista in datos)) {
    return null;
  }
  const filas: unknown = (datos as Record<string, unknown>)[lista];
  const fila: unknown = Array.isArray(filas) ? filas[0] : undefined;
  return typeof fila === "object" &&
    fila !== null &&
    "nog" in fila &&
    typeof fila.nog === "string"
    ? fila.nog
    : null;
}

function omitir(nombre: string, motivo: string) {
  omitidas++;
  console.log(`\n## ${nombre} omitida\n${motivo}`);
}

const oportunidades = await probar("buscar_oportunidades", {
  vista: "todas",
  limit: 2,
});
const nogAbierto = primerNog(oportunidades, "compras");
if (nogAbierto === null) {
  omitir("ver_oportunidad", "Sin compras abiertas para probar ver_oportunidad");
} else {
  await probar("ver_oportunidad", { nog: nogAbierto });
}

const analisis = await probar("explorar_compras", {
  entidad: "2342855",
  unidad: "52-154",
  proveedor: "GT-NIT-735442",
  codigo_igss: "10578",
  pestana: "procesos",
});
const nogProceso = primerNog(analisis, "procesos");
if (nogProceso === null) {
  omitir("ver_proceso", "Sin procesos para probar ver_proceso");
} else {
  await probar("ver_proceso", { nog: nogProceso });
}

await probar("compras_cercanas", {
  unidad: "52-154",
  proveedor: "GT-NIT-735442",
  codigo_igss: "10578",
  ventana: 0,
});
await probar("buscar_entidad_o_proveedor", { campo: "entidad", q: "igss" });

await cliente.close();

console.log(
  `\nResumen: ${respondieron} respondieron, ${fallaron} fallaron, ${omitidas} omitidas.`,
);
if (fallaron > 0) {
  process.exitCode = 1;
}
