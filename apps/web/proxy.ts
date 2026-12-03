import { NextResponse, type NextRequest } from "next/server";
import { redireccionV3 } from "@/lib/redirecciones";

/** Enlaces de la interfaz v3 que ya circulan: 308 a la vista v4. */
export function proxy(request: NextRequest): NextResponse {
  const { pathname, searchParams } = request.nextUrl;
  const destino = redireccionV3(pathname, searchParams);
  return destino === null
    ? NextResponse.next()
    : NextResponse.redirect(new URL(destino, request.url), 308);
}

export const config = {
  matcher: ["/", "/proceso/:nog*"],
};
