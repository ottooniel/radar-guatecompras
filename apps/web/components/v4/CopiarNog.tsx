"use client";

import { useEffect, useState } from "react";
import { Icono } from "./iconos";

/** v4.1: «Copiar NOG …» → «NOG copiado», o el NOG a la vista si falla. */
export function CopiarNog({ nog }: { nog: string }) {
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
          ? "NOG copiado"
          : copiado === false
            ? `Copia: ${nog}`
            : `Copiar NOG ${nog}`}
      </span>
    </button>
  );
}
