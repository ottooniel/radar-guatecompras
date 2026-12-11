import { describirFallo } from "@radar-guatecompras/core/fallos";
import { conectar } from "./postgres.js";
import { probarTls } from "./tls.js";

/**
 * Uso:
 *   pnpm tls host:puerto [host:puerto ...]
 *     Solo handshake TLS contra la CA de Supabase. Sin credenciales.
 *   pnpm tls --conexion
 *     Conecta con DATABASE_URL tal como la usan el ETL y la web y dice si el
 *     certificado quedó verificado. No imprime la cadena.
 */
const argumentos = process.argv.slice(2);

try {
  if (argumentos.includes("--conexion")) {
    await probarConexion();
  } else if (argumentos.length === 0) {
    throw new Error("Pasa host:puerto o --conexion");
  } else {
    for (const destino of argumentos) {
      await probarDestino(destino);
    }
  }
} catch (error) {
  console.error(describirFallo(error));
  process.exitCode = 1;
}

async function probarDestino(destino: string): Promise<void> {
  const [host, puerto] = destino.split(":");
  if (host === undefined || puerto === undefined) {
    throw new Error(`Destino inválido: ${destino}`);
  }
  // Primero sin CA propia: en Node, una CA agregada antes puede quedar en el
  // almacén compartido del proceso y falsear esta prueba.
  const sinCa = await probarTls(host, Number(puerto), undefined);
  const conCa = await probarTls(host, Number(puerto));
  console.log(
    `${destino} con CA de Supabase: ${conCa.autorizado ? "verificado" : `FALLA (${conCa.error})`}` +
      (conCa.autorizado
        ? ` · ${(conCa.cadena ?? []).join(" ← ")} · vence ${conCa.vence}`
        : ""),
  );
  console.log(
    `${destino} con CA del sistema: ${sinCa.autorizado ? `verificado · ${(sinCa.cadena ?? []).join(" ← ")}` : `rechazado (${sinCa.error})`}`,
  );
  if (!conCa.autorizado) {
    process.exitCode = 1;
  }
}

async function probarConexion(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl === undefined || databaseUrl === "") {
    throw new Error("Falta DATABASE_URL");
  }
  const client = await conectar(databaseUrl);
  try {
    const { rows } = await client.query<{ usuario: string }>(
      "SELECT current_user AS usuario",
    );
    const socket = (
      client as unknown as { connection: { stream: { authorized?: boolean } } }
    ).connection.stream;
    const verificado = socket.authorized === true;
    console.log(
      `Conectado como ${rows[0]?.usuario ?? "?"} · certificado ${verificado ? "verificado con la CA de Supabase" : "SIN verificar"}`,
    );
    if (!verificado) {
      process.exitCode = 1;
    }
  } finally {
    await client.end();
  }
}
