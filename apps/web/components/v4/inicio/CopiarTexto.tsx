"use client";

import { useEffect, useState } from "react";
import { Icono } from "../iconos";

/** Copia un comando o una configuración que ya está a la vista. */
export function CopiarTexto({
  texto,
  etiqueta,
}: {
  texto: string;
  /** Qué se copia, para el nombre accesible: «Copiar el comando de…». */
  etiqueta: string;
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
      className="btn btn-sec"
      onClick={() => {
        void (
          navigator.clipboard?.writeText(texto) ??
          Promise.reject(new Error("Sin portapapeles"))
        ).then(
          () => setCopiado(true),
          () => setCopiado(false),
        );
      }}
    >
      <Icono nombre="copy" />
      <span aria-live="polite">
        {copiado === true ? (
          "Copiado"
        ) : copiado === false ? (
          "Selecciónalo y cópialo"
        ) : (
          <>
            Copiar<span className="sr"> {etiqueta}</span>
          </>
        )}
      </span>
    </button>
  );
}
