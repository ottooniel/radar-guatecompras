const BASE_POR_OMISION = "https://radar-guatecompras.vercel.app";

export const MENSAJE_URL =
  "RADAR_URL tiene que ser https, o http://localhost para probar en local.";

/**
 * Origen de la API. Por omisión, producción. Solo https, salvo
 * http://localhost (con puerto). Otro http se rechaza.
 */
export function leerBase(valor: string | undefined): URL | { error: string } {
  const crudo = valor?.trim() || BASE_POR_OMISION;
  let url: URL;
  try {
    url = new URL(crudo);
  } catch {
    return { error: MENSAJE_URL };
  }
  const localhost = url.protocol === "http:" && url.hostname === "localhost";
  if (
    (url.protocol !== "https:" && !localhost) ||
    url.username !== "" ||
    url.password !== ""
  ) {
    return { error: MENSAJE_URL };
  }
  return url;
}
