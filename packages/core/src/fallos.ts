const LARGO_MAXIMO = 300;

/**
 * Un fallo para los logs (Vercel, GitHub Actions) sin datos sensibles:
 * nombre, código de Postgres (`23505`, `57014`, `ECONNREFUSED`...) y el
 * mensaje sin cadenas de conexión ni contraseñas, recortado.
 */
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

export function limpiarMensaje(mensaje: string): string {
  const limpio = mensaje
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"']+/gi, "[url]")
    .replace(/(password|contraseña|clave)\s*[=:]\s*\S+/gi, "$1=[oculto]")
    .replace(/\s+/g, " ")
    .trim();
  return limpio.length > LARGO_MAXIMO
    ? `${limpio.slice(0, LARGO_MAXIMO)}…`
    : limpio;
}
