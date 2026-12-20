"use client";

import { useState } from "react";
import { alternarGuardada, useGuardadas } from "./guardadas";

export function Guardar({
  nog,
  titulo,
  clase = "btn btn-gh",
  soloIcono = false,
}: {
  nog: string;
  titulo: string;
  clase?: string;
  /** v6.2: en la fila de la bandeja solo va el ícono (el nombre lo lleva aria-label). */
  soloIcono?: boolean;
}) {
  const guardada = useGuardadas()?.includes(nog) ?? false;
  const texto = guardada ? "Guardada" : "Guardar";
  // Solo tras el clic, nunca al cargar: dónde quedó.
  const [anuncio, setAnuncio] = useState("");
  return (
    <>
      <button
        type="button"
        className={clase}
        aria-pressed={guardada}
        aria-label={`${texto}: ${titulo}`}
        onClick={() => {
          alternarGuardada(nog);
          setAnuncio(
            guardada
              ? ""
              : "Guardada en la pestaña Guardados, solo en este navegador.",
          );
        }}
      >
        <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
          <path
            className="i-mark"
            d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z"
          />
        </svg>
        {soloIcono ? null : texto}
      </button>
      <span className="sr" aria-live="polite">
        {anuncio}
      </span>
    </>
  );
}
