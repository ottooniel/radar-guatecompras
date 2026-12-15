import { unstable_isUnrecognizedActionError } from "next/navigation";

export const SIN_CONEXION =
  "No pudimos conectar. Revisa tu conexión e inténtalo de nuevo.";

/** Tras un despliegue, la página vieja llama acciones que ya no existen. */
export const RADAR_ACTUALIZADO =
  "Radar se actualizó. Recarga la página e inténtalo de nuevo.";

/** Lo que la acción intentaba, para el aviso: «No pudimos guardar…». */
export type QueHacia = "guardar" | "mandar el enlace" | "cambiar los enlaces";

export interface Fallo {
  fallo: string;
}

/** El aviso que corresponde a una acción que rechazó. */
export function mensajeDeFallo(
  error: unknown,
  queHacia: QueHacia,
  enLinea = typeof navigator === "undefined" || navigator.onLine !== false,
): string {
  if (unstable_isUnrecognizedActionError(error)) {
    return RADAR_ACTUALIZADO;
  }
  if (!enLinea) {
    return SIN_CONEXION;
  }
  return `No pudimos ${queHacia}. Inténtalo en un momento.`;
}

/**
 * Una server action llamada desde el cliente rechaza si no hay red, si Radar
 * se volvió a desplegar o si el servidor falla. Sin esto el error sube a
 * error.tsx y se pierde lo escrito: aquí vuelve `{ fallo }` con el aviso.
 */
export async function sinCaerse<T>(
  accion: () => Promise<T>,
  queHacia: QueHacia,
): Promise<T | Fallo> {
  try {
    return await accion();
  } catch (error) {
    return { fallo: mensajeDeFallo(error, queHacia) };
  }
}

export function esFallo(valor: unknown): valor is Fallo {
  return typeof valor === "object" && valor !== null && "fallo" in valor;
}
