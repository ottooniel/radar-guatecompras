export const SIN_CONEXION =
  "No pudimos conectar. Revisa tu conexión e inténtalo de nuevo.";

/**
 * Una server action llamada desde el cliente rechaza si no hay red. Sin esto
 * el error sube a error.tsx y se pierde lo escrito: aquí vuelve `null`.
 */
export async function sinCaerse<T>(
  accion: () => Promise<T>,
): Promise<T | null> {
  try {
    return await accion();
  } catch {
    return null;
  }
}
