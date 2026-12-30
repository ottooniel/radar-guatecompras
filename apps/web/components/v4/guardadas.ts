"use client";

import { MAX_GUARDADAS } from "@radar-guatecompras/core/parametros";
import { useSyncExternalStore } from "react";

const CLAVE = "radar:guardadas";
const VACIAS: readonly string[] = [];

/** Copia en memoria: si el almacenamiento falla, sirve hasta cerrar la página. */
let guardadas: readonly string[] | undefined;
/** Las que se sabe que están escritas: las demás viven solo en memoria. */
let escritas: readonly string[] = VACIAS;
const oyentes = new Set<() => void>();

export function leerGuardadas(): readonly string[] {
  if (guardadas === undefined) {
    guardadas = escritas = deAlmacen();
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

/**
 * Guarda o quita. La más reciente primero; al pasar del tope sale la más
 * antigua (`salio`). Si el navegador no deja escribir (`guardo: false`), una que
 * ya estaba escrita no se quita y una nueva queda en memoria hasta recargar. Si
 * además sacaría a otra (`salio`), no entra: esa se perdería sin aviso al
 * escribir después.
 */
export function alternarGuardada(nog: string): {
  guardo: boolean;
  salio: string | null;
} {
  const actuales = leerGuardadas();
  const quita = actuales.includes(nog);
  const todas = quita
    ? actuales.filter((otra) => otra !== nog)
    : [nog, ...actuales];
  const siguientes = todas.slice(0, MAX_GUARDADAS);
  const salio = todas[MAX_GUARDADAS] ?? null;
  let guardo = true;
  try {
    localStorage.setItem(CLAVE, JSON.stringify(siguientes));
    escritas = siguientes;
  } catch {
    // Si solo estaba en memoria, quitarla de ahí basta.
    guardo = quita && !escritas.includes(nog);
  }
  if (guardo || (!quita && salio === null)) {
    guardadas = siguientes;
  }
  avisar();
  return { guardo, salio };
}

function avisar(): void {
  for (const oyente of oyentes) {
    oyente();
  }
}

function alCambiarAlmacen(evento: StorageEvent): void {
  if (evento.key === CLAVE || evento.key === null) {
    const ahora = deAlmacen();
    const soloAqui = leerGuardadas().filter(
      (nog) => !escritas.includes(nog) && !ahora.includes(nog),
    );
    // Entra todo lo escrito y, si cabe, lo que solo está en memoria.
    guardadas = [...soloAqui.slice(0, MAX_GUARDADAS - ahora.length), ...ahora];
    escritas = ahora;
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
