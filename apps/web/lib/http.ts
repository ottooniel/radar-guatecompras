/**
 * 15 minutos en el CDN y una hora sirviendo la respuesta vieja mientras
 * revalida. Solo para respuestas completas: el CSV va por partes y no se
 * cachea (si un lote falla, el cuerpo queda cortado con la cabecera ya enviada).
 */
export const CACHE_PUBLICO =
  "public, s-maxage=900, stale-while-revalidate=3600";

export function jsonOk(cuerpo: unknown): Response {
  return Response.json(cuerpo, {
    headers: { "cache-control": "no-store" },
  });
}

/** Datos publicados: el CDN puede guardarlos. Los errores siguen en no-store. */
export function jsonCacheable(cuerpo: unknown): Response {
  return Response.json(cuerpo, {
    headers: { "cache-control": CACHE_PUBLICO },
  });
}

export function jsonError(estado: number, error: string): Response {
  return Response.json(
    { error },
    { status: estado, headers: { "cache-control": "no-store" } },
  );
}

const LARGO_MAXIMO = 300;

/**
 * Deja rastro de un fallo en los logs del servidor (Vercel) sin datos
 * sensibles: nombre, código de Postgres (`23505`, `57014`, `ECONNREFUSED`...)
 * y el mensaje sin cadenas de conexión ni contraseñas, recortado.
 * Al cliente nunca le llega esto: recibe un mensaje genérico.
 */
export function registrarFallo(ruta: string, error: unknown): void {
  console.error(`No se pudo responder ${ruta}: ${describirFallo(error)}`);
}

export function describirFallo(error: unknown): string {
  if (!(error instanceof Error)) {
    return "Error desconocido";
  }
  const codigo = codigoDe(error);
  const partes = [codigo === null ? error.name : `${error.name} ${codigo}`];
  const mensaje = limpiarMensaje(error.message);
  if (mensaje !== "") {
    partes.push(mensaje);
  }
  return partes.join(": ");
}

function codigoDe(error: Error): string | null {
  const codigo = (error as { code?: unknown }).code;
  return typeof codigo === "string" && /^[A-Z0-9_]{1,40}$/.test(codigo)
    ? codigo
    : null;
}

function limpiarMensaje(mensaje: string): string {
  const limpio = mensaje
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"']+/gi, "[url]")
    .replace(/(password|contraseña|clave)\s*[=:]\s*\S+/gi, "$1=[oculto]")
    .replace(/\s+/g, " ")
    .trim();
  return limpio.length > LARGO_MAXIMO
    ? `${limpio.slice(0, LARGO_MAXIMO)}…`
    : limpio;
}
