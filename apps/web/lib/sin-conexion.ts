import { unstable_isUnrecognizedActionError } from "next/navigation";

export const SIN_CONEXION =
  "No pudimos conectar. Revisa tu conexión e inténtalo de nuevo.";

/** Tras un despliegue, la página vieja llama acciones que ya no existen. */
export const RADAR_ACTUALIZADO =
  "Radar se actualizó. Recarga la página e inténtalo de nuevo.";

/**
 * La acción no responde: pudo hacerse o no. Se muestra mientras sigue
 * esperando, porque React no suelta el estado hasta que la acción termina.
 * «¿Te sirve?» guarda una respuesta.
 */
export const SIN_RESPUESTA =
  "Radar está tardando en responder. Recarga la página para ver si se guardó.";

/** Reenviar el enlace y cambiar los enlaces no guardan nada a la vista. */
export const SIN_RESPUESTA_ACCION =
  "Radar está tardando en responder. Recarga la página para ver si se hizo.";

/**
 * Crear o editar una alerta: recargar borra lo escrito, así que no se pide
 * recargar sin decirlo.
 */
export const SIN_RESPUESTA_FORMULARIO =
  "Radar está tardando en responder. Espera un poco más: si recargas la página, se pierde lo que escribiste.";

/** Lo que la acción intentaba, para el aviso: «No pudimos guardar…». */
export type QueHacia = "guardar" | "mandar el enlace" | "cambiar los enlaces";

export interface Fallo {
  fallo: string;
}

/**
 * ¿La acción ya no existe en el servidor (Radar se volvió a desplegar)?
 * Envuelve la función inestable de Next y, si cambia o desaparece al
 * actualizar Next, reconoce el error por su nombre o su mensaje.
 */
export function esAccionDesconocida(
  error: unknown,
  deNext:
    ((e: unknown) => boolean) | undefined = unstable_isUnrecognizedActionError,
): boolean {
  if (typeof deNext === "function" && deNext(error)) {
    return true;
  }
  if (!(error instanceof Error)) {
    return false;
  }
  return (
    error.name === "UnrecognizedActionError" ||
    /Server Action .* was not found on the server/.test(error.message)
  );
}

/**
 * ¿El pedido no llegó por la red? Chrome dice «Failed to fetch», Safari
 * «Load failed» y Firefox «NetworkError when attempting to fetch resource».
 */
export function esFalloDeRed(error: unknown): boolean {
  return (
    error instanceof TypeError &&
    /failed to fetch|load failed|networkerror/i.test(error.message)
  );
}

/** El aviso que corresponde a una acción que rechazó. */
export function mensajeDeFallo(
  error: unknown,
  queHacia: QueHacia,
  enLinea = typeof navigator === "undefined" || navigator.onLine !== false,
): string {
  if (esAccionDesconocida(error)) {
    return RADAR_ACTUALIZADO;
  }
  if (!enLinea || esFalloDeRed(error)) {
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
