import { jsonOk } from "./http";

/** Más que esto y el monitor ya debe saber que algo anda mal. */
export const ESPERA_SALUD_MS = 5_000;

/**
 * 200 {"ok":true} si `consultar` responde a tiempo; si falla o tarda más de
 * `esperaMs`, 503 {"ok":false}. Sin detalles del fallo en la respuesta.
 */
export async function responderSalud(
  consultar: () => Promise<unknown>,
  esperaMs = ESPERA_SALUD_MS,
  alFallar: (error: unknown) => void = () => undefined,
): Promise<Response> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const agotado = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(
      () => rechazar(new Error(`Sin respuesta en ${esperaMs} ms`)),
      esperaMs,
    );
  });
  try {
    await Promise.race([consultar(), agotado]);
    return jsonOk({ ok: true });
  } catch (error) {
    alFallar(error);
    return Response.json(
      { ok: false },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  } finally {
    clearTimeout(reloj);
  }
}
