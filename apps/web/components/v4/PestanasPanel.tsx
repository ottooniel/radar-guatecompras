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
  if (!destino) return 0;
  for (let nodo: Destino | null = destino; nodo; nodo = nodo.parentElement) {
    const { id } = nodo;
    const indice = paneles.findIndex((panel) => panel.id === id);
    if (indice !== -1) return indice;
  }
  return anterior ?? 0;
}

/** Desplaza solo la fila hasta mostrar la pestaña completa. */
export function desplazarPestana(
  fila: { scrollLeft: number; getBoundingClientRect: () => DOMRect },
  pestana: { getBoundingClientRect: () => DOMRect },
) {
  const caja = fila.getBoundingClientRect();
  const tab = pestana.getBoundingClientRect();
  if (tab.left < caja.left) fila.scrollLeft -= caja.left - tab.left;
  else if (tab.right > caja.right) fila.scrollLeft += tab.right - caja.right;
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
      if (!hash) {
        elegir((anterior) => anterior ?? 0);
        return;
      }
      const id = window.location.hash.slice(1);
      const destino = id ? document.getElementById(id) : null;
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
    if (activo === null || !fila.current) return;
    const tab = document.getElementById("tab-" + paneles[activo]?.id);
    if (tab) desplazarPestana(fila.current, tab);
  }, [activo, paneles]);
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
      <div
        ref={fila}
        role="tablist"
        aria-label={nombre}
        className={"tabs " + aspecto}
        // Hasta hidratar no se ve (v4.css); una vista puede guardarle su lugar.
        data-espera={listo ? undefined : ""}
      >
        {paneles.map(({ id, rotulo }, i) => (
          <button
            key={id}
            id={"tab-" + id}
            type="button"
            role="tab"
            className="tab"
            aria-selected={i === (activo ?? 0)}
            aria-controls={id}
            tabIndex={i === (activo ?? 0) ? 0 : -1}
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
