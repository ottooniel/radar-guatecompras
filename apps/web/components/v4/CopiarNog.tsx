"use client";

import { useEffect, useState } from "react";
import { Icono } from "./iconos";

/** v4.1: «Copiar NOG …» → «NOG copiado», o el NOG a la vista si falla. */
export function CopiarNog({
  nog,
  tipo = "NOG",
}: {
  nog: string;
  tipo?: "NOG" | "NPG";
}) {
  const [copiado, setCopiado] = useState<boolean | null>(null);
  useEffect(() => {
    if (copiado === null) {
      return;
    }
    const espera = setTimeout(() => setCopiado(null), 2200);
    return () => clearTimeout(espera);
  }, [copiado]);
  return (
    <button
      type="button"
      className="btn btn-gh"
      onClick={() => {
        void (
          navigator.clipboard?.writeText(nog) ??
          Promise.reject(new Error("Sin portapapeles"))
        ).then(
          () => setCopiado(true),
          () => setCopiado(false),
        );
      }}
    >
      <Icono nombre="copy" />
      <span aria-live="polite">
        {copiado === true
          ? `${tipo} copiado`
          : copiado === false
            ? `Copia: ${nog}`
            : `Copiar ${tipo} ${nog}`}
      </span>
    </button>
  );
}
