"use client";

import { useEffect, useRef } from "react";

/** Entre el título y el tooltip. En explorar.css, .ptip::before cubre ese hueco. */
const HUECO = 8;
const MARGEN = 16;

/**
 * El título completo de Procesos cuando la tabla lo corta a dos líneas. Uno
 * solo para toda la tabla: escucha en el elemento que la contiene. Es un
 * popover para que no lo recorte ningún contenedor. Va con aria-hidden porque
 * el enlace ya lleva el título completo en su nombre accesible.
 */
export function TooltipTitulo() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const caja = ref.current;
    const zona = caja?.parentElement;
    if (!caja || !zona || !("showPopover" in caja)) {
      return;
    }
    let enlace: Element | null = null;

    const ocultar = () => {
      if (enlace !== null) {
        enlace = null;
        caja.hidePopover();
      }
    };
    const colocar = () => {
      if (enlace === null) {
        return;
      }
      const { top, bottom, left } = enlace.getBoundingClientRect();
      const { clientWidth, clientHeight } = document.documentElement;
      const cabecera = zona.querySelector("th")?.getBoundingClientRect();
      if (bottom <= (cabecera?.bottom ?? 0) || top >= clientHeight) {
        ocultar();
        return;
      }
      const x = Math.min(left - 12, clientWidth - MARGEN - caja.offsetWidth);
      const cabeAbajo =
        bottom + HUECO + caja.offsetHeight + MARGEN <= clientHeight;
      caja.style.left = `${Math.max(MARGEN, x)}px`;
      caja.style.top = `${cabeAbajo ? bottom + HUECO : top - HUECO - caja.offsetHeight}px`;
    };
    const mostrar = (titulo: Element) => {
      if (titulo === enlace) {
        return;
      }
      ocultar();
      if (titulo.scrollHeight > titulo.clientHeight + 1) {
        enlace = titulo;
        caja.textContent = titulo.textContent;
        caja.showPopover();
        colocar();
      }
    };
    const tituloDe = (evento: Event) =>
      (evento.target as Element).closest(".pn");
    const conTeclado = () => enlace?.matches(":focus-visible") === true;

    const control = new AbortController();
    const opciones = { signal: control.signal, passive: true };
    zona.addEventListener(
      "pointerover",
      (evento) => {
        // Sobre el tooltip no se cierra (WCAG 1.4.13); al tocar no aparece.
        if (
          evento.pointerType === "touch" ||
          caja.contains(evento.target as Node)
        ) {
          return;
        }
        const titulo = tituloDe(evento);
        if (titulo !== null) {
          mostrar(titulo);
        } else if (!conTeclado()) {
          ocultar();
        }
      },
      opciones,
    );
    zona.addEventListener(
      "pointerleave",
      () => {
        if (!conTeclado()) {
          ocultar();
        }
      },
      opciones,
    );
    zona.addEventListener(
      "focusin",
      (evento) => {
        const titulo = tituloDe(evento);
        if (titulo?.matches(":focus-visible")) {
          mostrar(titulo);
        }
      },
      opciones,
    );
    zona.addEventListener(
      "focusout",
      () => {
        if (enlace?.matches(":hover") !== true) {
          ocultar();
        }
      },
      opciones,
    );
    document.addEventListener(
      "keydown",
      (evento) => {
        if (evento.key === "Escape") {
          ocultar();
        }
      },
      opciones,
    );
    window.addEventListener("scroll", colocar, opciones);
    window.addEventListener("resize", colocar, opciones);
    return () => control.abort();
  }, []);

  return <div className="ptip" ref={ref} popover="manual" aria-hidden="true" />;
}
