"use client";

import type { OrdenBandeja } from "@radar-guatecompras/core/parametros";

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
  return (
    <form className="ord" action="/oportunidades" method="get">
      {campos.map(([clave, valor], i) => (
        <input key={`${clave}-${i}`} type="hidden" name={clave} value={valor} />
      ))}
      <label className="t-sm mut" htmlFor="orden">
        Orden
      </label>
      <select
        className="in"
        id="orden"
        name="orden"
        defaultValue={actual}
        onChange={(evento) => evento.currentTarget.form?.requestSubmit()}
      >
        <option value="relevancia">Más relevantes</option>
        <option value="recientes">Más recientes</option>
      </select>
      <noscript>
        <button className="btn btn-sec" type="submit">
          Ordenar
        </button>
      </noscript>
    </form>
  );
}
