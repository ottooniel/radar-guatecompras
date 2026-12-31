"use client";

import { useEffect } from "react";

/**
 * Otro <title>, igual al de la página, al final de <head>. En cada cambio de
 * parámetros Next quita el suyo antes de poner el nuevo; si su anunciador mira
 * en medio, no ve título y dice en voz alta el h1 (#119).
 *
 * Va en un layout, que sigue montado al cambiar los parámetros y llega con el
 * esqueleto. Y con un efecto, no en el JSX: al hidratar, React toma como suyo
 * el primer <title> del documento y el otro se quedaría al salir de la página.
 *
 * Se borra, con los layout.tsx que lo usan, cuando Next publique su arreglo
 * (`vercel/next.js` PR 103026).
 */
export function TituloFijo({ texto }: { texto: string }) {
  useEffect(() => {
    const titulo = document.createElement("title");
    titulo.textContent = texto;
    document.head.append(titulo);
    return () => titulo.remove();
  }, [texto]);
  return null;
}
