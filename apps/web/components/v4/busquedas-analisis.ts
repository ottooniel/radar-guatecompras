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
const MAXIMO = 30;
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
      ? valor.filter(esBusqueda).slice(0, MAXIMO)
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
 * ¿Este navegador deja guardar? En modo privado de algunos navegadores, o con
 * el almacenamiento bloqueado, falla y lo guardado se pierde al recargar.
 */
export function sePuedeGuardar(): boolean {
  try {
    const prueba = `${CLAVE}:prueba`;
    localStorage.setItem(prueba, "1");
    localStorage.removeItem(prueba);
    return true;
  } catch {
    return false;
  }
}

/**
 * Guarda o quita `busqueda` (por su consulta). La más reciente primero.
 * Devuelve `false` si el navegador no dejó guardar (queda solo en memoria).
 */
export function alternarBusqueda(busqueda: BusquedaAnalisis): boolean {
  const actuales = leerBusquedas();
  busquedas = actuales.some((b) => b.consulta === busqueda.consulta)
    ? actuales.filter((b) => b.consulta !== busqueda.consulta)
    : [busqueda, ...actuales].slice(0, MAXIMO);
  let guardo = true;
  try {
    localStorage.setItem(CLAVE, JSON.stringify(busquedas));
  } catch {
    // Sin almacenamiento, queda solo en memoria.
    guardo = false;
  }
  for (const oyente of oyentes) {
    oyente();
  }
  return guardo;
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
