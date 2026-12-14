"use client";

import { useLinkStatus } from "next/link";
import { useEffect, useRef } from "react";

function ocupar(elemento: Element | null | undefined, activo: boolean) {
  if (!activo || !elemento) {
    return;
  }
  elemento.setAttribute("aria-busy", "true");
  return () => elemento.removeAttribute("aria-busy");
}

/**
 * Mientras `activo`, la zona con ese id queda atenuada y con aria-busy. Los
 * enlaces van con prefetch={false}: sin esto, en red lenta el clic no hace
 * nada visible hasta que responde el servidor.
 */
export function useZonaOcupada(zona: string, activo: boolean): void {
  useEffect(
    () => ocupar(document.getElementById(zona), activo),
    [zona, activo],
  );
}

/**
 * Dentro de un <Link>: ocupa `zona` mientras ese enlace navega. Sin zona (va a
 * otra página), se atenúa el propio enlace.
 */
export function Pendiente({ zona }: { zona?: string }) {
  const { pending } = useLinkStatus();
  const marca = useRef<HTMLSpanElement>(null);
  useEffect(
    () =>
      ocupar(
        zona === undefined
          ? marca.current?.closest("a")
          : document.getElementById(zona),
        pending,
      ),
    [zona, pending],
  );
  return zona === undefined ? <span ref={marca} hidden /> : null;
}
