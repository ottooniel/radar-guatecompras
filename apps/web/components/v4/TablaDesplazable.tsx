"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Contenedor de tabla con scroll horizontal: región con nombre y, solo si de
 * verdad desborda, `tabIndex=0` para que el teclado pueda desplazarla (Safari
 * no enfoca solo los contenedores con scroll). Por debajo de 1200 px la tabla
 * se ve como tarjetas y no desborda: ahí no queda una parada de foco vacía.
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
      role="region"
      aria-label={etiqueta}
      tabIndex={desborda ? 0 : undefined}
    >
      {children}
    </div>
  );
}
