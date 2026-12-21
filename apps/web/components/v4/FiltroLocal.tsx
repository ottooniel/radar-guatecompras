"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

function planoDe(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

/** Filas o grupos que el buscador local puede ocultar. */
export function filasDeFiltro(nodo: ParentNode): HTMLElement[] {
  const grupos = [...nodo.querySelectorAll<HTMLElement>(".cc table > tbody")];
  const sueltas = [
    ...nodo.querySelectorAll<HTMLElement>("tbody tr, ol.items > li"),
  ].filter((fila) => fila.closest(".cc") === null);
  return [...grupos, ...sueltas];
}

/**
 * Buscador rápido sobre las filas ya pintadas. No cambia la URL ni la API:
 * oculta las que no contienen el texto.
 */
export function FiltroLocal({
  etiqueta,
  children,
}: {
  etiqueta: string;
  children: ReactNode;
}) {
  const id = useId();
  const caja = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [visibles, setVisibles] = useState<number | null>(null);
  const plano = useMemo(() => planoDe(q).trim(), [q]);
  useEffect(() => {
    const nodo = caja.current;
    if (nodo === null) {
      return;
    }
    const filas = filasDeFiltro(nodo);
    let n = 0;
    for (const fila of filas) {
      if (plano === "") {
        fila.hidden = false;
        n += 1;
        continue;
      }
      const texto = planoDe(fila.textContent ?? "");
      const ok = texto.includes(plano);
      fila.hidden = !ok;
      if (ok) {
        n += 1;
      }
    }
    setVisibles(n);
  }, [plano]);
  return (
    <div className="floc">
      <label className="fl" htmlFor={id}>
        {etiqueta}
      </label>
      <input
        className="in"
        id={id}
        type="search"
        value={q}
        autoComplete="off"
        placeholder="Filtra lo que ves en esta página"
        onChange={(e) => setQ(e.target.value)}
      />
      {plano !== "" && visibles === 0 && (
        <p className="t-sm mut" role="status">
          Sin coincidencias en esta página.
        </p>
      )}
      <div className="floc-c" ref={caja}>
        {children}
      </div>
    </div>
  );
}
