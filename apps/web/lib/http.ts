import { describirFallo } from "@radar-guatecompras/core/fallos";

export { describirFallo };

/**
 * 15 minutos en el CDN y una hora sirviendo la respuesta vieja mientras
 * revalida. Solo para respuestas completas: el CSV va por partes y no se
 * cachea (si un lote falla, el cuerpo queda cortado con la cabecera ya enviada).
 */
export const CACHE_PUBLICO =
  "public, s-maxage=900, stale-while-revalidate=3600";

/**
 * Para compras abiertas, que cierran a su hora: 5 minutos y 5 más sirviendo la
 * vieja. Una cerrada no sale como abierta más de 10 minutos.
 */
export const CACHE_ABIERTAS =
  "public, s-maxage=300, stale-while-revalidate=300";

export function jsonOk(cuerpo: unknown): Response {
  return Response.json(cuerpo, {
    headers: { "cache-control": "no-store" },
  });
}

/** Datos publicados: el CDN puede guardarlos. Los errores siguen en no-store. */
export function jsonCacheable(
  cuerpo: unknown,
  cache = CACHE_PUBLICO,
): Response {
  return Response.json(cuerpo, {
    headers: { "cache-control": cache },
  });
}

export function jsonError(estado: number, error: string): Response {
  return Response.json(
    { error },
    { status: estado, headers: { "cache-control": "no-store" } },
  );
}

/**
 * Deja rastro de un fallo en los logs del servidor (Vercel) sin datos
 * sensibles (describirFallo, en core). Al cliente nunca le llega esto:
 * recibe un mensaje genérico.
 */
export function registrarFallo(ruta: string, error: unknown): void {
  console.error(`No se pudo responder ${ruta}: ${describirFallo(error)}`);
}
