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

/** `null` si el navegador no deja leer: no se sabe qué hay escrito. */
function deAlmacen(): readonly BusquedaAnalisis[] | null {
  let crudo: string | null;
  try {
    crudo = localStorage.getItem(CLAVE);
  } catch {
    return null;
  }
  try {
    const valor: unknown = JSON.parse(crudo ?? "[]");
    return Array.isArray(valor)
      ? valor.filter(esBusqueda).slice(0, MAX_BUSQUEDAS)
      : VACIAS;
  } catch {
    return VACIAS;
  }
}

/**
 * Trae lo que haya escrito otra pestaña. Si no se puede leer devuelve `false` y
 * conserva la copia en memoria.
 */
function sincronizar(): boolean {
  const ahora = deAlmacen();
  // Sin lectura, fija lo que se ve: si no, el clic leería otra cosa y podría
  // quitarla.
  busquedas = ahora ?? busquedas ?? VACIAS;
  return ahora !== null;
}

export function leerBusquedas(): readonly BusquedaAnalisis[] {
  if (busquedas === undefined) {
    sincronizar();
  }
  return busquedas ?? VACIAS;
}

/** Si el navegador deja escribir algo chico, aunque ahora falte espacio. */
function probarAlmacen(): boolean {
  try {
    const clave = `${CLAVE}:prueba`;
    localStorage.setItem(clave, "1");
    localStorage.removeItem(clave);
    return true;
  } catch (error) {
    // Con la cuota agotada tampoco cabe la prueba. Si ya hay algo escrito, es
    // falta de espacio, no bloqueo.
    return (
      error instanceof DOMException &&
      error.name === "QuotaExceededError" &&
      localStorage.length > 0
    );
  }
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

/** Lo que dejó el último intento; si no ha habido, la prueba, una sola vez. */
let estado: EstadoAlmacen | undefined;

export function estadoAlmacen(): EstadoAlmacen {
  return (estado ??= probarAlmacen() ? "ok" : "bloqueado");
}

/**
 * Guarda o quita `busqueda` (por su consulta), según lo que se veía al hacer
 * clic, sobre lo que haya escrito ahora. La más reciente primero; al pasar del
 * tope sale la más antigua (`salio`, su título). `guardo` es `false` si el
 * navegador no dejó leer o escribir: la lista no cambia. Sin leer no se escribe:
 * se perdería lo de otra pestaña.
 */
export function alternarBusqueda(busqueda: BusquedaAnalisis): {
  guardo: boolean;
  salio: string | null;
} {
  const esta = () =>
    leerBusquedas().some((b) => b.consulta === busqueda.consulta);
  const quita = esta();
  const legible = sincronizar();
  const otras = leerBusquedas().filter((b) => b.consulta !== busqueda.consulta);
  const todas = quita ? otras : [busqueda, ...otras];
  const siguientes = todas.slice(0, MAX_BUSQUEDAS);
  if (legible) {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(siguientes));
      busquedas = siguientes;
      estado = "ok";
    } catch {
      // `busquedas` no cambia.
    }
  }
  // Aunque no se haya podido escribir, vale si otra pestaña ya hizo lo mismo.
  const guardo = esta() !== quita;
  if (!guardo && !quita) {
    estado = legible && probarAlmacen() ? "lleno" : "bloqueado";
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
    sincronizar();
    for (const oyente of oyentes) {
      oyente();
    }
  }
}

function suscribir(oyente: () => void): () => void {
  if (oyentes.size === 0) {
    window.addEventListener("storage", alCambiarAlmacen);
    // Mientras nadie escuchaba, otra pestaña pudo cambiar la lista.
    sincronizar();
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
