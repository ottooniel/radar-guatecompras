"use client";

import { useLinkStatus } from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/** Una navegación propia, con router.push: useLinkStatus no la ve. */
export const Navegando = createContext(false);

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

/** Está siempre arriba de la lista, en Oportunidades y en Análisis. */
export const PESTANA_ACTIVA = 'nav.tabs [aria-current="page"]';

/**
 * Dentro de un <Link> que desaparece al navegar, como una ficha o el último
 * «Siguiente →»: si se va con el foco puesto, lo pasa al elemento con id `a` o,
 * si no está, a la pestaña activa; sin esto caería en <body>. No lo toca si la persona ya está en otro control
 * ni con Atrás y Adelante, que no pulsan el enlace.
 */
export function PasarFoco({ a = "" }: { a?: string }) {
  const delEnlace = useLinkStatus().pending;
  const propia = useContext(Navegando);
  const pending = delEnlace || propia;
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
            (
              document.getElementById(a) ??
              document.querySelector<HTMLElement>(PESTANA_ACTIVA)
            )?.focus({ preventScroll: true });
          }
        });
      }
    };
  }, [pending, a]);
  return null;
}

/**
 * El texto de una región viva. Llega 200 ms después, aparte del cambio anterior:
 * Chrome junta los de 150 ms, y si la región se vacía y vuelve a decir lo mismo
 * en ese rato, no suena. Dentro de `zona`, espera además a que se desocupe: con
 * aria-busy el lector calla. Con otro `key` se repite aunque el texto sea igual.
 */
export function Anuncio({ texto, zona }: { texto: string; zona?: string }) {
  const [dicho, setDicho] = useState("");
  useEffect(() => {
    const espera = setInterval(() => {
      if (zona && document.getElementById(zona)?.hasAttribute("aria-busy")) {
        return;
      }
      clearInterval(espera);
      setDicho(texto);
    }, 200);
    return () => clearInterval(espera);
  }, [texto, zona]);
  return dicho;
}
