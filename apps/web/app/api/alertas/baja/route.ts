import { darDeBaja } from "@radar-guatecompras/core/alertas";
import { idDeCorreo } from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { registrarFallo } from "@/lib/http";

const responder = (estado: number, texto: string) =>
  new Response(texto, {
    status: estado,
    headers: {
      "cache-control": "no-store",
      "content-type": "text/plain; charset=utf-8",
      "x-robots-tag": "noindex",
    },
  });

const token = (peticion: Request) =>
  new URL(peticion.url).searchParams.get("t") ?? "";

/**
 * Baja con un clic desde el cliente de correo (RFC 8058): sin confirmar,
 * porque así lo exige el estándar.
 */
export async function POST(peticion: Request): Promise<Response> {
  const leido = idDeCorreo(token(peticion), "baja");
  if (leido === null) {
    return responder(400, "Este enlace ya no sirve.");
  }
  try {
    return (await darDeBaja(obtenerPool(), leido.id, new Date()))
      ? responder(200, "Ya no te escribiremos sobre esta alerta.")
      : responder(400, "Este enlace ya no sirve.");
  } catch (error) {
    registrarFallo("/api/alertas/baja", error);
    return responder(503, "No pudimos darte de baja. Inténtalo de nuevo.");
  }
}

/** Un cliente que abre el enlace en el navegador: a la página que confirma. */
export function GET(peticion: Request): Response {
  const destino = `/alertas/baja?${new URLSearchParams({ t: token(peticion) })}`;
  return new Response(null, {
    status: 303,
    headers: { location: destino, "cache-control": "no-store" },
  });
}
