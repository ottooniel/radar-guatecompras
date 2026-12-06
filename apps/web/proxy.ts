import { NextResponse, type NextRequest } from "next/server";
import { redireccionV3 } from "@/lib/redirecciones";

/**
 * Antes de la página (que transmite y ya no puede cambiar el estado):
 * - buscar solo un número de NOG en la bandeja: 307 a su detalle, que sabe
 *   decir si no está en Radar. Sin consultar la base.
 * - enlaces de la interfaz v3 que ya circulan: 308 a la vista v4.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname, searchParams } = request.nextUrl;
  const nog = nogBuscado(pathname, searchParams);
  if (nog !== null) {
    return NextResponse.redirect(
      new URL(`/oportunidades/${nog}`, request.url),
      307,
    );
  }
  const destino = redireccionV3(pathname, searchParams);
  return destino === null
    ? NextResponse.next()
    : NextResponse.redirect(new URL(destino, request.url), 308);
}

/** `q` es solo un NOG (7 a 9 dígitos) en /oportunidades. */
function nogBuscado(ruta: string, search: URLSearchParams): string | null {
  const q = search.getAll("q");
  if (ruta !== "/oportunidades" || q.length !== 1) {
    return null;
  }
  const nog = q[0]?.trim() ?? "";
  return /^[1-9]\d{6,8}$/.test(nog) ? nog : null;
}

export const config = {
  matcher: ["/", "/proceso/:nog*", "/oportunidades"],
};
