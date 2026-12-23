"use client";

import { useEffect } from "react";

/**
 * «MCP» del encabezado enlaza a /#mcp. Si ya se está en Inicio, Next cambia la
 * URL sin avisar con `hashchange`, que es lo que oye PestanasPanel: aquí se
 * hace el cambio como lo hace esa pieza y se lleva la vista a las pestañas.
 */
export function AbrirPestana({ dentro }: { dentro: string }) {
  useEffect(() => {
    const abrir = (evento: MouseEvent) => {
      if (
        evento.button !== 0 ||
        evento.metaKey ||
        evento.ctrlKey ||
        evento.shiftKey ||
        evento.altKey
      ) {
        return;
      }
      const enlace = (evento.target as Element).closest?.("a");
      const zona = document.getElementById(dentro);
      if (
        !enlace ||
        !zona ||
        enlace.pathname !== window.location.pathname ||
        document.getElementById(enlace.hash.slice(1))?.parentElement !== zona
      ) {
        return;
      }
      // Antes que el Link de Next: con preventDefault ya no navega.
      evento.preventDefault();
      if (window.location.hash !== enlace.hash) {
        history.pushState(history.state, "", enlace.hash);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }
      requestAnimationFrame(() => zona.scrollIntoView({ block: "start" }));
    };
    document.addEventListener("click", abrir, true);
    return () => document.removeEventListener("click", abrir, true);
  }, [dentro]);
  return null;
}
