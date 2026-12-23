"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

interface Destino {
  id: string;
  parentElement: Destino | null;
}

export function panelDeAncla(
  paneles: readonly { id: string }[],
  destino: Destino | null,
  anterior: number | null,
) {
  for (let nodo = destino; nodo; nodo = nodo.parentElement) {
    const { id } = nodo;
    const indice = paneles.findIndex((panel) => panel.id === id);
    if (indice !== -1) return indice;
  }
  return anterior ?? 0;
}

export function alinearAncla(
  inicial: boolean,
  tipo: NavigationTimingType | undefined,
) {
  return inicial && tipo === "navigate";
}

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
  const [activo, elegir] = useState<number | null>(null);
  const listo = activo !== null;
  useEffect(() => {
    function sincronizar() {
      const id = window.location.hash.slice(1);
      const destino = hash ? document.getElementById(id) : null;
      elegir((anterior) => panelDeAncla(paneles, destino, anterior));
    }
    sincronizar();
    if (!hash) return;
    window.addEventListener("hashchange", sincronizar);
    return () => window.removeEventListener("hashchange", sincronizar);
  }, [hash, paneles]);

  const fila = useRef<HTMLDivElement>(null);
  const inicial = useRef(true);
  const idActivo = activo === null ? undefined : paneles[activo]?.id;
  useEffect(() => {
    if (!hash || !idActivo) return;
    const panel = document.getElementById(idActivo);
    const destino = document.getElementById(window.location.hash.slice(1));
    // El navegador ubicó el fragmento cuando aún se veían todos los paneles.
    // Respeta la posición de historial y los cambios de pestaña por teclado o clic.
    const primera = inicial.current;
    inicial.current = false;
    if (destino && destino === panel) {
      const entrada = performance.getEntriesByType("navigation")[0] as
        PerformanceNavigationTiming | undefined;
      if (alinearAncla(primera, entrada?.type))
        fila.current?.scrollIntoView({ block: "start" });
    } else if (destino && panel?.contains(destino)) {
      destino.scrollIntoView();
    }
  }, [hash, idActivo]);

  function activar(i: number) {
    const panel = paneles[i];
    if (!panel) return;
    if (hash) {
      history.pushState(history.state, "", "#" + panel.id);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } else elegir(i);
    document.getElementById("tab-" + panel.id)?.focus({ preventScroll: true });
  }
  return (
    <>
      {listo && (
        <div
          ref={fila}
          role="tablist"
          aria-label={nombre}
          className={"tabs " + aspecto}
        >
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
