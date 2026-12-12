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
let copia: string | undefined;
const oyentes = new Set<() => void>();

function leer(): string {
  if (copia === undefined) {
    try {
      copia = localStorage.getItem(CLAVE) ?? "[]";
    } catch {
      copia = "[]";
    }
  }
  return copia;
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
export function guardarAlerta(nueva: MiAlerta): void {
  const actuales = aLista(leer());
  const antes = actuales.find((a) => a.id === nueva.id);
  const junta = { ...antes, ...nueva };
  if (JSON.stringify(antes) === JSON.stringify(junta)) {
    return;
  }
  copia = JSON.stringify(
    [junta, ...actuales.filter((a) => a.id !== nueva.id)].slice(0, 20),
  );
  try {
    localStorage.setItem(CLAVE, copia);
  } catch {
    // Sin almacenamiento, queda solo en memoria.
  }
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

function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

/** Vacía en el servidor y al hidratar. */
export function useMisAlertas(): MiAlerta[] {
  const crudo = useSyncExternalStore(suscribir, leer, () => "[]");
  return useMemo(() => aLista(crudo), [crudo]);
}
