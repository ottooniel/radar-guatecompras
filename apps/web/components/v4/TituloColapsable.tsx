"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";

/**
 * Título del detalle (v4.2): se corta en 3 líneas y «Ver título completo» lo
 * abre. El botón solo aparece si el título de verdad se corta; el lector de
 * pantalla lee el título entero siempre (line-clamp no lo esconde). Sin JS
 * no se corta (detalle.css, `scripting: enabled`).
 */
/** Quita signos que quedarían colgando si el título se corta. */
export function sinSignosColgantes(titulo: string): string {
  return titulo.replace(/[\s;:,.\-–—]+$/u, "").trim();
}

export function TituloColapsable({ titulo }: { titulo: string }) {
  const limpio = sinSignosColgantes(titulo);
  const id = useId();
  const ref = useRef<HTMLHeadingElement>(null);
  const [cortado, setCortado] = useState(false);
  const [completo, setCompleto] = useState(false);
  useLayoutEffect(() => {
    const h1 = ref.current;
    if (h1 === null) {
      return;
    }
    const medir = () => {
      if (h1.dataset.full !== "true") {
        setCortado(h1.scrollHeight > h1.clientHeight + 1);
      }
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(h1);
    return () => observador.disconnect();
  }, []);
  return (
    <>
      <h1 ref={ref} id={id} className="t-page ttl" data-full={completo}>
        {limpio}
      </h1>
      {(cortado || completo) && (
        <button
          type="button"
          className="lnk t-sm ttl-b"
          aria-expanded={completo}
          aria-controls={id}
          onClick={() => setCompleto(!completo)}
        >
          {completo ? "Ver menos" : "Ver título completo"}
        </button>
      )}
    </>
  );
}
