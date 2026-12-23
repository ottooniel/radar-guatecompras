"use client";
import { useState, useSyncExternalStore, type ReactNode } from "react";

function escuchar(cambio: () => void) {
  window.addEventListener("hashchange", cambio);
  return () => window.removeEventListener("hashchange", cambio);
}
const servidor = () => null;
const fragmento = () => window.location.hash.slice(1);

export function siguiente(tecla: string, i: number, n: number) {
  switch (tecla) {
    case "Home":
      return 0;
    case "End":
      return n - 1;
    case "ArrowLeft":
      return (i + n - 1) % n;
    case "ArrowRight":
      return (i + 1) % n;
    default:
      return null;
  }
}

/** Cada id debe ser único en la página y apto para un fragmento de URL. */
export function PestanasPanel({
  nombre,
  paneles,
  aspecto = "subrayado",
  hash = false,
}: {
  nombre: string;
  paneles: readonly { id: string; rotulo: string; contenido: ReactNode }[];
  aspecto?: "subrayado" | "segmentado";
  hash?: boolean;
}) {
  const [indice, elegir] = useState(0);
  const ancla = useSyncExternalStore(escuchar, fragmento, servidor);
  const listo = ancla !== null;
  const activo = hash
    ? Math.max(
        0,
        paneles.findIndex((p) => p.id === ancla),
      )
    : indice;
  function activar(i: number) {
    const panel = paneles[i];
    if (!panel) return;
    if (hash) {
      history.pushState(history.state, "", "#" + panel.id);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } else elegir(i);
    document.getElementById("tab-" + panel.id)?.focus();
  }
  return (
    <>
      {listo && (
        <div role="tablist" aria-label={nombre} className={"tabs " + aspecto}>
          {paneles.map(({ id, rotulo }, i) => (
            <button
              key={id}
              id={"tab-" + id}
              type="button"
              role="tab"
              className="tab"
              aria-selected={i === activo}
              aria-controls={id}
              tabIndex={i === activo ? 0 : -1}
              onClick={() => activar(i)}
              onKeyDown={(e) => {
                const j = siguiente(e.key, i, paneles.length);
                if (j !== null) {
                  e.preventDefault();
                  activar(j);
                }
              }}
            >
              {rotulo}
            </button>
          ))}
        </div>
      )}
      {paneles.map(({ id, rotulo, contenido }, i) => (
        <section
          key={id}
          id={id}
          role={listo ? "tabpanel" : undefined}
          aria-labelledby={listo ? "tab-" + id : undefined}
          hidden={listo && i !== activo}
          tabIndex={listo ? 0 : undefined}
        >
          {!listo && <h2>{rotulo}</h2>}
          {contenido}
        </section>
      ))}
    </>
  );
}
