"use client";

import { usePathname, useSelectedLayoutSegments } from "next/navigation";
import { useEffect, useRef } from "react";

/** Se vio «Radar tardó en responder» y después nadie ha dicho la página. */
let huboError = false;

/** La llama ese error al aparecer: puede llegar cuando nadie mira (#127). */
export function anotarError() {
  huboError = true;
}

const hayError = () => document.querySelector(".estado-alerta") !== null;
const tituloEnHead = () => document.querySelector("head > title");

/**
 * Next mira justo después, en la misma pasada: ve el título de antes y calla.
 * Si no, diría el de la página con el error en pantalla, como si abriera.
 */
function callarANext(visto: string) {
  const titulo = document.createElement("title");
  titulo.textContent = visto;
  document.head.prepend(titulo);
  queueMicrotask(() => titulo.remove());
}

/**
 * Dice el título de la página nueva cuando el anunciador de Next calla (#121).
 *
 * En cada cambio de ruta, Next mira una sola vez el título, o el h1 si no hay
 * título, y habla solo si es distinto del anterior. Al abrir una ficha todavía
 * no llega ninguno de los dos; y las dos fichas de un NOG llevan el mismo.
 *
 * Aquí se mira lo mismo en la misma pasada de efectos, justo antes que él: si
 * él va a hablar, esto calla. Va en el layout raíz, después de la página,
 * porque una región viva solo se anuncia si ya existía al cambiar.
 *
 * Tras un error, la página se dice cuando el reintento la abre, aunque ya se
 * hubiera dicho o sea la carga directa: lo último que se oyó es que falló. Del
 * error se encarga su `role="alert"`.
 *
 * Cuando Next espere al título (vercel/next.js#103026), hablarían los dos:
 * `e2e/titulo.spec.ts` lo detecta al actualizarlo.
 */
export function AnuncioDeRuta() {
  const ruta = usePathname();
  // Otro arreglo cada vez que Next vuelve a mirar: también al cambiar los
  // parámetros o ir atrás dentro de la misma página.
  const mirada = useSelectedLayoutSegments();
  const region = useRef<HTMLParagraphElement>(null);
  const antes = useRef<{
    ruta: string;
    /** Lo último que vio Next. */
    visto: string;
    /** Cambió la página y nadie la ha dicho. */
    falta: boolean;
    /** El título de la carga directa: puede quedarse al salir (#122). */
    deLaCarga: Element | null;
    rutaDeLaCarga: string;
  }>(null);

  useEffect(() => {
    const previo = antes.current;
    const conError = hayError();
    if (previo && previo.ruta !== ruta && !conError) huboError = false;
    const abriendo = huboError && document.querySelector("h1") === null;
    if (previo && (conError || abriendo)) callarANext(previo.visto);
    const visto =
      document.title || document.querySelector("h1")?.innerText || "";
    if (previo === null) {
      // Carga directa: esta página ya la dice el lector.
      const deLaCarga = tituloEnHead();
      antes.current = {
        ruta,
        visto,
        falta: false,
        deLaCarga,
        rutaDeLaCarga: ruta,
      };
      return;
    }
    const hablaNext = visto !== "" && visto !== previo.visto && !conError;
    const falta =
      (previo.falta || previo.ruta !== ruta || huboError) && !hablaNext;
    const ahora = { ...previo, ruta, visto, falta };
    antes.current = ahora;
    if (hablaNext) huboError = false;
    // El reintento vuelve a pasar por aquí.
    if (!falta || conError) return;

    const parrafo = region.current!;
    let pausa: number | undefined;
    const observador = new MutationObserver(alLlegar);
    function alLlegar() {
      const titulo = tituloEnHead();
      if (titulo === null) return;
      if (titulo === ahora.deLaCarga && ruta !== ahora.rutaDeLaCarga) return;
      // El título puede llegar con el esqueleto, y la página todavía fallar.
      if (document.querySelector("h1") === null) return;
      observador.disconnect();
      // Sin pausa, borrar un texto y escribir otro igual no se nota. Y si el
      // título llegó con otro cambio de ruta, la limpieza alcanza a cancelarlo.
      pausa = window.setTimeout(() => {
        // Se dirá si el reintento la abre.
        if (hayError()) return;
        ahora.falta = false;
        huboError = false;
        parrafo.textContent = document.title;
      }, 150);
    }
    observador.observe(document, { childList: true, subtree: true });
    alLlegar();
    return () => {
      observador.disconnect();
      clearTimeout(pausa);
      parrafo.textContent = "";
    };
  }, [ruta, mirada]);

  return (
    <p
      ref={region}
      aria-live="polite"
      style={{
        position: "fixed",
        top: 0,
        width: 1,
        height: 1,
        overflow: "hidden",
        clipPath: "inset(50%)",
        whiteSpace: "nowrap",
      }}
    />
  );
}
