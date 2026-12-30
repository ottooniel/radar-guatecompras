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
    sincronizar();
  }
  return guardadas ?? VACIAS;
}

/** `null` si el navegador no deja leer: no se sabe qué hay escrito. */
function deAlmacen(): readonly string[] | null {
  let crudo: string | null;
  try {
    crudo = localStorage.getItem(CLAVE);
  } catch {
    return null;
  }
  try {
    const valor: unknown = JSON.parse(crudo ?? "[]");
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
 * Trae lo que haya escrito otra pestaña. Si no se puede leer devuelve `false` y
 * conserva la copia en memoria.
 */
function sincronizar(): boolean {
  const ahora = deAlmacen();
  if (ahora === null) {
    // Fija lo que se ve: si no, el clic leería otra cosa y podría quitarla.
    guardadas ??= VACIAS;
    return false;
  }
  const soloAqui = (guardadas ?? VACIAS).filter(
    (nog) => !escritas.includes(nog) && !ahora.includes(nog),
  );
  // Entra todo lo escrito y, si cabe, lo que solo está en memoria.
  guardadas = [...soloAqui.slice(0, MAX_GUARDADAS - ahora.length), ...ahora];
  escritas = ahora;
  return true;
}

/**
 * Guarda o quita, según lo que se veía al hacer clic, sobre lo que haya escrito
 * ahora. Si no se puede leer tampoco se escribe: se perdería lo de otra pestaña.
 * La más reciente primero; al pasar del tope sale la más
 * antigua (`salio`). Si el navegador no deja escribir (`guardo: false`), una que
 * ya estaba escrita no se quita y una nueva queda en memoria hasta recargar. Si
 * además sacaría a otra (`salio`), no entra: esa se perdería sin aviso al
 * escribir después.
 */
export function alternarGuardada(nog: string): {
  guardo: boolean;
  salio: string | null;
} {
  const quita = leerGuardadas().includes(nog);
  const legible = sincronizar();
  const otras = leerGuardadas().filter((otra) => otra !== nog);
  const todas = quita ? otras : [nog, ...otras];
  const siguientes = todas.slice(0, MAX_GUARDADAS);
  const salio = todas[MAX_GUARDADAS] ?? null;
  if (legible) {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(siguientes));
      escritas = siguientes;
    } catch {
      // `escritas` no cambia.
    }
  }
  // Aunque no se haya podido escribir, vale si lo escrito ya estaba así: solo
  // estaba en memoria u otra pestaña hizo lo mismo.
  const guardo = escritas.includes(nog) !== quita;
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
    sincronizar();
    avisar();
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
export function useGuardadas(): readonly string[] | null {
  return useSyncExternalStore(suscribir, leerGuardadas, () => null);
}
