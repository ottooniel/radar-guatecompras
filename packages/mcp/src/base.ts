const BASE_POR_OMISION = "https://radar-guatecompras.vercel.app";

export const MENSAJE_URL =
  "RADAR_URL tiene que ser https, o http://localhost, http://127.0.0.1 o http://[::1] para probar en local.";

const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Origen de la API. Por omisión, producción. Solo https, salvo http en
 * localhost, 127.0.0.1 o [::1] (con puerto). Otro http se rechaza.
 */
export function leerBase(valor: string | undefined): URL | { error: string } {
  const crudo = valor?.trim() || BASE_POR_OMISION;
  let url: URL;
  try {
    url = new URL(crudo);
  } catch {
    return { error: MENSAJE_URL };
  }
  const local = url.protocol === "http:" && HOSTS_LOCALES.has(url.hostname);
  if (
    (url.protocol !== "https:" && !local) ||
    url.username !== "" ||
    url.password !== ""
  ) {
    return { error: MENSAJE_URL };
  }
  return url;
}
