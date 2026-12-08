"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Contenedor de tabla con scroll horizontal. Solo si de verdad desborda es
 * una región con nombre y `tabIndex=0`, para que el teclado pueda desplazarla
 * (Safari no enfoca solo los contenedores con scroll). Sin desborde (tarjetas
 * por debajo de 1200 px, o una tabla que cabe) es un div sin rol: no queda una
 * región vacía anidada en «Tabla de resultados» ni una parada de foco de más.
 * La tabla ya tiene su caption.
 */
export function TablaDesplazable({
  etiqueta,
  children,
}: {
  etiqueta: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [desborda, setDesborda] = useState(false);

  useEffect(() => {
    const elemento = ref.current;
    if (elemento === null) {
      return;
    }
    const medir = () =>
      setDesborda(elemento.scrollWidth > elemento.clientWidth + 1);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(elemento);
    const tabla = elemento.firstElementChild;
    if (tabla !== null) {
      observador.observe(tabla);
    }
    return () => observador.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className="scroll tw2"
      role={desborda ? "region" : undefined}
      aria-label={desborda ? etiqueta : undefined}
      tabIndex={desborda ? 0 : undefined}
    >
      {children}
    </div>
  );
}
