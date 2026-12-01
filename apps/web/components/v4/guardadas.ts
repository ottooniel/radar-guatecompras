"use client";

import { MAX_GUARDADAS } from "@radar-guatecompras/core/parametros";
import { useSyncExternalStore } from "react";

const CLAVE = "radar:guardadas";
const VACIAS: readonly string[] = [];

/** Copia en memoria: si el almacenamiento falla, sirve hasta cerrar la página. */
let guardadas: readonly string[] | undefined;
const oyentes = new Set<() => void>();

export function leerGuardadas(): readonly string[] {
  if (guardadas === undefined) {
    guardadas = deAlmacen();
  }
  return guardadas;
}

function deAlmacen(): readonly string[] {
  try {
    const valor: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? "[]");
    if (!Array.isArray(valor)) {
      return VACIAS;
    }
    const nogs = valor.filter(
      (nog): nog is string =>
        typeof nog === "string" && /^[1-9]\d{0,17}$/.test(nog),
    );
    return [...new Set(nogs)].slice(0, MAX_GUARDADAS);
  } catch {
    return VACIAS;
  }
}

/** La más reciente primero; al pasar del tope sale la más antigua. */
export function alternarGuardada(nog: string): void {
  const actuales = leerGuardadas();
  guardadas = actuales.includes(nog)
    ? actuales.filter((otra) => otra !== nog)
    : [nog, ...actuales].slice(0, MAX_GUARDADAS);
  try {
    localStorage.setItem(CLAVE, JSON.stringify(guardadas));
  } catch {
    // Sin almacenamiento, queda solo en memoria.
  }
  avisar();
}

function avisar(): void {
  for (const oyente of oyentes) {
    oyente();
  }
}

function alCambiarAlmacen(evento: StorageEvent): void {
  if (evento.key === CLAVE || evento.key === null) {
    guardadas = deAlmacen();
    avisar();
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
export function useGuardadas(): readonly string[] | null {
  return useSyncExternalStore(suscribir, leerGuardadas, () => null);
}
