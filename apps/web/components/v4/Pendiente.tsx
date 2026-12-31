"use client";

import { useLinkStatus } from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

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

/**
 * Dentro de un <Link> que desaparece al navegar, como una ficha o el último
 * «Siguiente →»: si se va con el foco puesto, lo pasa al elemento con id `a`;
 * sin esto caería en <body>. No lo toca si la persona ya está en otro control
 * ni con Atrás y Adelante, que no pulsan el enlace.
 */
export function PasarFoco({ a }: { a: string }) {
  const { pending } = useLinkStatus();
  useLayoutEffect(() => {
    const enlace = document.activeElement;
    if (!pending || enlace === document.body) {
      return;
    }
    return () => {
      // React corre esto antes de quitar el enlace, y la microtarea, ya con la
      // página nueva.
      if (document.activeElement === enlace) {
        queueMicrotask(() => {
          if (document.activeElement === document.body) {
            document.getElementById(a)?.focus({ preventScroll: true });
          }
        });
      }
    };
  }, [pending, a]);
  return null;
}

/**
 * El texto de una región viva. Llega 200 ms después: ya sin aria-busy, que hace
 * callar al lector, y aparte del cambio anterior (Chrome junta los de 150 ms:
 * si la región se vacía y vuelve a decir lo mismo en ese rato, no suena). Con
 * otro `key` se repite aunque el texto sea igual.
 */
export function Anuncio({ texto }: { texto: string }) {
  const [dicho, setDicho] = useState("");
  useEffect(() => {
    const espera = setTimeout(() => setDicho(texto), 200);
    return () => clearTimeout(espera);
  }, [texto]);
  return dicho;
}
