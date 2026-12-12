"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * Título del detalle (v4.2): se corta en 3 líneas y «Ver título completo» lo
 * abre. El botón solo aparece si el título de verdad se corta; el lector de
 * pantalla lee el título entero siempre (line-clamp no lo esconde).
 */
export function TituloColapsable({ titulo }: { titulo: string }) {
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
      <h1 ref={ref} className="t-page ttl" data-full={completo}>
        {titulo}
      </h1>
      {(cortado || completo) && (
        <button
          type="button"
          className="lnk t-sm ttl-b"
          aria-expanded={completo}
          onClick={() => setCompleto(!completo)}
        >
          {completo ? "Ver menos" : "Ver título completo"}
        </button>
      )}
    </>
  );
}
