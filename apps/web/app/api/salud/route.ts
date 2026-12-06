import { obtenerPool } from "@/lib/db";
import { registrarFallo } from "@/lib/http";
import { responderSalud } from "@/lib/salud";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Para monitores: las páginas transmiten y responden 200 aunque la base esté
 * caída. Esta dice si el rol puede leer tenders en 5 s.
 */
export async function GET(): Promise<Response> {
  return responderSalud(
    () => obtenerPool().query("SELECT 1 FROM tenders LIMIT 1"),
    undefined,
    (error) => registrarFallo("GET /api/salud", error),
  );
}
