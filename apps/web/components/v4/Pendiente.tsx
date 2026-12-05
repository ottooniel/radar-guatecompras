"use client";

import { useLinkStatus } from "next/link";
import { useEffect } from "react";

/**
 * Mientras `activo`, la zona con ese id queda atenuada y con aria-busy. Los
 * enlaces van con prefetch={false}: sin esto, en red lenta el clic no hace
 * nada visible hasta que responde el servidor.
 */
export function useZonaOcupada(zona: string, activo: boolean): void {
  useEffect(() => {
    const elemento = document.getElementById(zona);
    if (!activo || elemento === null) {
      return;
    }
    elemento.setAttribute("aria-busy", "true");
    return () => elemento.removeAttribute("aria-busy");
  }, [zona, activo]);
}

/** Dentro de un <Link>: ocupa `zona` mientras ese enlace navega. */
export function Pendiente({ zona }: { zona: string }) {
  useZonaOcupada(zona, useLinkStatus().pending);
  return null;
}
