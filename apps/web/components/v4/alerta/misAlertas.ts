"use client";

import { useMemo, useSyncExternalStore } from "react";

/** Las alertas de este navegador: enlaces firmados, nunca correos. */
export interface MiAlerta {
  id: string;
  ver: string;
  editar?: string;
  nombre: string;
  zona: string;
}

const CLAVE = "radar:alertas";
/** Lo que se ve, en texto: useSyncExternalStore necesita un valor estable. */
let copia: string | undefined;
/** Lo último que se leyó o se escribió. */
let escritas: readonly MiAlerta[] = [];
/** Lo que no se pudo escribir: dura hasta cerrar la página o el próximo guardado. */
let pendientes: readonly MiAlerta[] = [];
const oyentes = new Set<() => void>();

function leer(): string {
  if (copia === undefined) {
    sincronizar();
  }
  return copia ?? "[]";
}

function aLista(crudo: string): MiAlerta[] {
  try {
    const valor: unknown = JSON.parse(crudo);
    return Array.isArray(valor)
      ? valor.filter(
          (a): a is MiAlerta =>
            typeof a?.id === "string" &&
            typeof a.ver === "string" &&
            typeof a.nombre === "string",
        )
      : [];
  } catch {
    return [];
  }
}

/** Agrega o actualiza; un `editar` ya guardado no se pierde. */
function conAlerta(
  lista: readonly MiAlerta[],
  nueva: MiAlerta,
): readonly MiAlerta[] {
  const antes = lista.find((a) => a.id === nueva.id);
  const junta = { ...antes, ...nueva };
  return JSON.stringify(antes) === JSON.stringify(junta)
    ? lista
    : [junta, ...lista.filter((a) => a.id !== nueva.id)].slice(0, 20);
}

/**
 * Trae lo que haya escrito otra pestaña y le suma lo pendiente. Si el navegador
 * no deja leer devuelve `false` y conserva lo que se veía.
 */
function sincronizar(): boolean {
  let legible = true;
  try {
    escritas = aLista(localStorage.getItem(CLAVE) ?? "[]");
  } catch {
    legible = false;
  }
  copia = JSON.stringify(pendientes.reduceRight(conAlerta, escritas));
  return legible;
}

/**
 * Guarda sobre lo que haya escrito ahora. Si no se puede leer tampoco se
 * escribe: se perdería lo de otra pestaña.
 */
export function guardarAlerta(nueva: MiAlerta): void {
  pendientes = conAlerta(pendientes, nueva);
  if (sincronizar()) {
    try {
      localStorage.setItem(CLAVE, leer());
      escritas = aLista(leer());
      pendientes = [];
    } catch {
      // Queda pendiente, solo en memoria.
    }
  }
  avisar();
}

function avisar(): void {
  for (const oyente of oyentes) {
    oyente();
  }
}

/** El id va en claro dentro del token; sirve para no repetir la alerta. */
export function idDeToken(token: string): string {
  try {
    const datos = token.split(".")[0]!.replace(/-/g, "+").replace(/_/g, "/");
    return atob(datos).split("|")[1] ?? token;
  } catch {
    return token;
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

/** Vacía en el servidor y al hidratar. */
export function useMisAlertas(): MiAlerta[] {
  const crudo = useSyncExternalStore(suscribir, leer, () => "[]");
  return useMemo(() => aLista(crudo), [crudo]);
}
