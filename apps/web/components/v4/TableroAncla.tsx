"use client";
import { useEffect } from "react";

// El ancla existe antes de que Suspense sustituya la reserva por las cifras.
export function TableroAncla() {
  useEffect(() => {
    if (location.hash !== "#calc") return;
    const destino = document.getElementById("calc");
    const tablero = destino?.closest(".tablero");
    if (!destino || !tablero) return;
    const eventos = [
      "wheel",
      "touchstart",
      "pointerdown",
      "keydown",
      "hashchange",
    ];
    const observador = new ResizeObserver(alinear);
    function terminar() {
      observador.disconnect();
      for (const evento of eventos)
        window.removeEventListener(evento, terminar);
    }
    function alinear() {
      if (location.hash === "#calc")
        destino?.scrollIntoView({ block: "start" });
      if (!tablero?.querySelector(".tablero-carga")) terminar();
    }
    for (const evento of eventos)
      window.addEventListener(evento, terminar, { passive: true });
    observador.observe(tablero);
    return terminar;
  }, []);
  return null;
}
