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

/**
 * Agrega o actualiza; un `editar` ya guardado no se pierde. Si los enlaces ya
 * se cambiaron, los de antes no sirven y no reemplazan a los nuevos.
 */
function conAlerta(
  lista: readonly MiAlerta[],
  nueva: MiAlerta,
): readonly MiAlerta[] {
  const antes = lista.find((a) => a.id === nueva.id);
  if (antes && versionDe(antes.ver) > versionDe(nueva.ver)) {
    return lista;
  }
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
    // Fuera lo que ya está escrito o quedó atrás.
    pendientes = pendientes.filter((p) => conAlerta(escritas, p) !== escritas);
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

/** Van en claro dentro del token: propósito, id, vencimiento y versión. */
function datosDeToken(token: string): string[] {
  try {
    return atob(
      token.split(".")[0]!.replace(/-/g, "+").replace(/_/g, "/"),
    ).split("|");
  } catch {
    return [];
  }
}

/** Sirve para no repetir la alerta. */
export function idDeToken(token: string): string {
  return datosDeToken(token)[1] ?? token;
}

/** Sube cada vez que se cambian los enlaces de la alerta. */
function versionDe(token: string): number {
  return Number(datosDeToken(token)[3] ?? 0);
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
