"use client";

import { alternarGuardada, useGuardadas } from "./guardadas";

export function Guardar({ nog, titulo }: { nog: string; titulo: string }) {
  const guardada = useGuardadas()?.includes(nog) ?? false;
  const texto = guardada ? "Guardada" : "Guardar";
  return (
    <button
      type="button"
      className="btn btn-gh"
      aria-pressed={guardada}
      aria-label={`${texto}: ${titulo}`}
      onClick={() => alternarGuardada(nog)}
    >
      <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
        <path
          className="i-mark"
          d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z"
        />
      </svg>
      {texto}
    </button>
  );
}
