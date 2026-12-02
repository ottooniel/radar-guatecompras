import "server-only";

/**
 * La hora actual. Fuera de producción se puede fijar con RADAR_AHORA (ISO 8601
 * con zona) para que e2e use la fecha del fixture; en producción se ignora.
 */
export function leerAhora(
  fuente: Record<string, string | undefined> = process.env,
): Date {
  const fija = fuente.RADAR_AHORA?.trim() ?? "";
  if (fuente.NODE_ENV === "production" || fija === "") {
    return new Date();
  }
  const fecha = new Date(fija);
  if (Number.isNaN(fecha.getTime())) {
    throw new Error("RADAR_AHORA no es una fecha ISO 8601");
  }
  return fecha;
}
