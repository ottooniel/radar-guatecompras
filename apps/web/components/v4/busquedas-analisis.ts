"use client";

import { useSyncExternalStore } from "react";

/** Una búsqueda de Explorar guardada en el navegador. */
export interface BusquedaAnalisis {
  /** Consulta de /analisis, sin «?». Es la clave. */
  consulta: string;
  titulo: string;
  /** Cuándo se guardó (ISO). */
  guardada: string;
  /** Fecha de los datos al guardar («24 de noviembre»), o null. */
  corte: string | null;
}

const CLAVE = "radar:analisis:busquedas";
export const MAX_BUSQUEDAS = 30;
const VACIAS: readonly BusquedaAnalisis[] = [];

/** Copia en memoria: si el almacenamiento falla, sirve hasta cerrar la página. */
let busquedas: readonly BusquedaAnalisis[] | undefined;
const oyentes = new Set<() => void>();

function esBusqueda(valor: unknown): valor is BusquedaAnalisis {
  if (typeof valor !== "object" || valor === null) {
    return false;
  }
  const b = valor as Record<string, unknown>;
  return (
    typeof b.consulta === "string" &&
    b.consulta.length <= 2000 &&
    typeof b.titulo === "string" &&
    typeof b.guardada === "string" &&
    (b.corte === null || typeof b.corte === "string")
  );
}

function deAlmacen(): readonly BusquedaAnalisis[] {
  try {
    const valor: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? "[]");
    return Array.isArray(valor)
      ? valor.filter(esBusqueda).slice(0, MAX_BUSQUEDAS)
      : VACIAS;
  } catch {
    return VACIAS;
  }
}

export function leerBusquedas(): readonly BusquedaAnalisis[] {
  if (busquedas === undefined) {
    busquedas = deAlmacen();
  }
  return busquedas;
}

/**
 * Si el navegador deja escribir, aunque ahora falte espacio: lo dice la prueba
 * chica, una sola vez por página, o una escritura que funcionó.
 */
let prueba: boolean | undefined;
/**
 * Resultado del último intento de escribir la lista. La prueba chica puede
 * caber aunque la lista no, así que si ya hubo un intento real, ese manda.
 */
let ultimoReal: boolean | undefined;

function probarAlmacen(): boolean {
  if (prueba !== undefined) {
    return prueba;
  }
  try {
    const clave = `${CLAVE}:prueba`;
    localStorage.setItem(clave, "1");
    localStorage.removeItem(clave);
    prueba = true;
  } catch (error) {
    // Con la cuota agotada tampoco cabe la prueba. Si ya hay algo escrito, es
    // falta de espacio, no bloqueo.
    prueba =
      error instanceof DOMException &&
      error.name === "QuotaExceededError" &&
      localStorage.length > 0;
  }
  return prueba;
}

/**
 * Cómo está el almacenamiento para la nota del menú:
 * - «bloqueado»: el navegador no deja escribir nada (modo privado de algunos
 *   navegadores, almacenamiento apagado).
 * - «lleno»: escribir sí se puede, pero el último guardado no cupo; las que ya
 *   estaban siguen ahí.
 * - «ok»: se guardan.
 * Un fallo al quitar no cuenta: la nota habla de guardar.
 */
export type EstadoAlmacen = "ok" | "bloqueado" | "lleno";

export function estadoAlmacen(): EstadoAlmacen {
  if (!probarAlmacen()) {
    return "bloqueado";
  }
  return ultimoReal === false ? "lleno" : "ok";
}

/**
 * Guarda o quita `busqueda` (por su consulta). La más reciente primero; al
 * pasar del tope sale la más antigua (`salio`, su título). `guardo` es `false`
 * si el navegador no dejó escribir: la lista no cambia.
 */
export function alternarBusqueda(busqueda: BusquedaAnalisis): {
  guardo: boolean;
  salio: string | null;
} {
  const actuales = leerBusquedas();
  const quita = actuales.some((b) => b.consulta === busqueda.consulta);
  const todas = quita
    ? actuales.filter((b) => b.consulta !== busqueda.consulta)
    : [busqueda, ...actuales];
  const siguientes = todas.slice(0, MAX_BUSQUEDAS);
  let guardo: boolean;
  try {
    localStorage.setItem(CLAVE, JSON.stringify(siguientes));
    busquedas = siguientes;
    guardo = prueba = true;
  } catch {
    guardo = false;
  }
  if (!quita || guardo) {
    ultimoReal = guardo;
  }
  for (const oyente of oyentes) {
    oyente();
  }
  return {
    guardo,
    salio: guardo ? (todas[MAX_BUSQUEDAS]?.titulo ?? null) : null,
  };
}

function alCambiarAlmacen(evento: StorageEvent): void {
  if (evento.key === CLAVE || evento.key === null) {
    busquedas = deAlmacen();
    for (const oyente of oyentes) {
      oyente();
    }
  }
}

function suscribir(oyente: () => void): () => void {
  if (oyentes.size === 0) {
    window.addEventListener("storage", alCambiarAlmacen);
  }
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
    if (oyentes.size === 0) {
      window.removeEventListener("storage", alCambiarAlmacen);
    }
  };
}

/** `null` en el servidor y al hidratar: todavía no se sabe. */
export function useBusquedas(): readonly BusquedaAnalisis[] | null {
  return useSyncExternalStore(suscribir, leerBusquedas, () => null);
}
