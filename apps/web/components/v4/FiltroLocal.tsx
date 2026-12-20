"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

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
  const plano = useMemo(
    () =>
      q.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es").trim(),
    [q],
  );
  useEffect(() => {
    const nodo = caja.current;
    if (nodo === null) {
      return;
    }
    const filas = nodo.querySelectorAll<HTMLElement>(
      "tbody tr, ol.items > li, .cc > table > tbody",
    );
    for (const fila of filas) {
      if (plano === "") {
        fila.hidden = false;
        continue;
      }
      const texto = (fila.textContent ?? "")
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLocaleLowerCase("es");
      fila.hidden = !texto.includes(plano);
    }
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
      <div className="floc-c" ref={caja}>
        {children}
      </div>
    </div>
  );
}
