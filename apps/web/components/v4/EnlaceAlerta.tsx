"use client";

import type { MouseEvent } from "react";

const RUTA = "/oportunidades/alerta";

/**
 * Lleva a crear la alerta con lo escrito en el buscador de la misma sección.
 * Un `<a>` y no `Link`: el destino se arma al hacer clic, y así también sirve
 * abrirlo en otra pestaña.
 */
export function EnlaceAlerta({ children }: { children: string }) {
  const armar = (e: MouseEvent<HTMLAnchorElement>) => {
    const form = e.currentTarget.closest("section")?.querySelector("form");
    const search = new URLSearchParams();
    for (const [campo, valor] of new FormData(form ?? undefined)) {
      if (typeof valor === "string" && valor.trim() !== "") {
        // `vendes` y no `q`: la caja queda con el texto tal como se escribió.
        search.append(campo === "q" ? "vendes" : campo, valor.trim());
      }
    }
    e.currentTarget.href = search.size > 0 ? `${RUTA}?${search}` : RUTA;
  };
  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a href={RUTA} onClick={armar} onAuxClick={armar} onContextMenu={armar}>
      {children}
    </a>
  );
}
