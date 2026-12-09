import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { crearServidor } from "../src/server.js";

/**
 * Una consulta real por herramienta. No corre en CI.
 * RADAR_URL por omisión es producción. Para los endpoints de 16a, antes
 * del deploy: RADAR_URL=http://localhost:3000 pnpm --filter @radar-guatecompras/mcp humo
 */

const CONSULTAS: [string, Record<string, unknown>][] = [
  [
    "buscar_oportunidades",
    { q: "mejoramiento vitamina supervision", limit: 2 },
  ],
  ["ver_oportunidad", { nog: "29956382" }],
  [
    "explorar_compras",
    {
      entidad: "2342855",
      unidad: "52-154",
      proveedor: "GT-NIT-735442",
      codigo_igss: "10578",
      pestana: "procesos",
    },
  ],
  ["ver_proceso", { nog: "32781431" }],
  [
    "compras_cercanas",
    {
      unidad: "52-154",
      proveedor: "GT-NIT-735442",
      codigo_igss: "10578",
      ventana: 0,
    },
  ],
  ["buscar_entidad_o_proveedor", { campo: "entidad", q: "igss" }],
];

const [clienteT, servidorT] = InMemoryTransport.createLinkedPair();
await crearServidor().connect(servidorT);
const cliente = new Client({ name: "humo", version: "0.1.0" });
await cliente.connect(clienteT);

console.log(
  `RADAR_URL=${process.env.RADAR_URL?.trim() || "https://radar-guatecompras.vercel.app"}`,
);

for (const [nombre, argumentos] of CONSULTAS) {
  const inicio = performance.now();
  const resultado = await cliente.callTool({
    name: nombre,
    arguments: argumentos,
  });
  const ms = Math.round(performance.now() - inicio);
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
  const recorte = lineas.slice(0, 8).join("\n");
  console.log(
    `\n## ${nombre} ${ms} ms ${resultado.isError === true ? "ERROR" : "ok"}`,
  );
  console.log(recorte);
  if (lineas.length > 8) {
    console.log(`… ${lineas.length - 8} líneas más`);
  }
}

await cliente.close();
