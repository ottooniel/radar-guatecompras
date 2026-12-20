"use client";

import type { OrdenBandeja } from "@radar-guatecompras/core/parametros";
import { useRef } from "react";
import { SelectCustom } from "./SelectCustom";

/**
 * «Orden: Más relevantes / Más recientes» (v6.2). Es un GET con la búsqueda
 * en campos ocultos: al cambiar, se envía; sin JS, con el botón.
 */
export function Orden({
  actual,
  campos,
}: {
  actual: OrdenBandeja;
  /** La búsqueda de la página, sin orden ni página. */
  campos: [string, string][];
}) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form className="ord" action="/oportunidades" method="get" ref={form}>
      {campos.map(([clave, valor], i) => (
        <input key={`${clave}-${i}`} type="hidden" name={clave} value={valor} />
      ))}
      <label className="t-sm mut" id="orden-l" htmlFor="orden">
        Orden
      </label>
      <SelectCustom
        id="orden"
        name="orden"
        labelledBy="orden-l"
        defaultValue={actual}
        options={[
          { valor: "relevancia", nombre: "Más relevantes" },
          { valor: "recientes", nombre: "Más recientes" },
        ]}
        onChange={() => {
          queueMicrotask(() => form.current?.requestSubmit());
        }}
      />
      <noscript>
        <button className="btn btn-sec" type="submit">
          Ordenar
        </button>
      </noscript>
    </form>
  );
}
