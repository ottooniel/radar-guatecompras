"use client";

import { useEffect, useState } from "react";

/** Sin respuesta en este tiempo, se avisa que Radar está tardando. */
const LIMITE_MS = 15_000;

/**
 * True mientras `ocupado` lleva más de 15 s. El aviso se pone con un
 * temporizador, fuera de la transición: si no, React no lo pinta hasta que
 * la acción termina.
 */
export function useTardanza(ocupado: boolean): boolean {
  const [tarda, setTarda] = useState(false);
  useEffect(() => {
    if (!ocupado) {
      return;
    }
    const reloj = setTimeout(() => setTarda(true), LIMITE_MS);
    return () => {
      clearTimeout(reloj);
      setTarda(false);
    };
  }, [ocupado]);
  return tarda && ocupado;
}
