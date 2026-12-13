"use client";

// aria-invalid va en el role="group" del paso o filtro que falla.
/* eslint-disable jsx-a11y/role-supports-aria-props */

import { MAX_UNIDADES } from "@radar-guatecompras/core/parametros";
import { useEffect, useState } from "react";
import { Icono } from "../iconos";

export interface Unidad {
  valor: string;
  nombre: string;
}

/**
 * Buscador de unidades compradoras, con las sugerencias de «+ Filtro» de
 * Explorar. Cada elegida lleva un campo oculto `name` para los formularios GET.
 */
export function SelectorUnidades({
  id,
  elegidas,
  onCambio,
  name,
  error,
}: {
  id: string;
  elegidas: Unidad[];
  onCambio: (unidades: Unidad[]) => void;
  name?: string;
  error?: string;
}) {
  const [q, setQ] = useState("");
  const [sugeridas, setSugeridas] = useState<Unidad[]>([]);

  useEffect(() => {
    if (q.trim().length < 2) {
      return;
    }
    const corte = new AbortController();
    const espera = setTimeout(() => {
      fetch(
        `/analisis/sugerencias?campo=unidad&q=${encodeURIComponent(q.trim())}`,
        { signal: corte.signal },
      )
        .then((r) => (r.ok ? (r.json() as Promise<Unidad[]>) : []))
        .then(setSugeridas)
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(espera);
      corte.abort();
    };
  }, [q]);

  const visibles =
    q.trim().length < 2
      ? []
      : sugeridas.filter((s) => !elegidas.some((e) => e.valor === s.valor));

  return (
    <div
      className="fld"
      role="group"
      aria-labelledby={`${id}-l`}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-e` : undefined}
      tabIndex={-1}
    >
      <label className="fl" id={`${id}-l`} htmlFor={id}>
        Solo de estas unidades compradoras{" "}
        <span className="opt">(opcional)</span>
      </label>
      {elegidas.length > 0 && (
        <div className="toks">
          {elegidas.map((u) => (
            <span className="tok" key={u.valor}>
              {u.nombre}
              {name && <input type="hidden" name={name} value={u.valor} />}
              <button
                type="button"
                aria-label={`Quitar ${u.nombre}`}
                onClick={() =>
                  onCambio(elegidas.filter((e) => e.valor !== u.valor))
                }
              >
                <Icono nombre="x" />
              </button>
            </span>
          ))}
        </div>
      )}
      {elegidas.length < MAX_UNIDADES && (
        <input
          className="in"
          id={id}
          type="search"
          autoComplete="off"
          placeholder="Busca por nombre"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
            }
          }}
        />
      )}
      {visibles.length > 0 && (
        <ul className="sug">
          {visibles.map((s) => (
            <li key={s.valor}>
              <button
                type="button"
                className="lnk"
                onClick={() => {
                  onCambio([...elegidas, s]);
                  setQ("");
                }}
              >
                {s.nombre}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="err" id={`${id}-e`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
