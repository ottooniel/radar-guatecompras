"use client";

import { MAX_RUBROS } from "@radar-guatecompras/core/parametros";
import { useState } from "react";
import { SelectorUnidades, type Unidad } from "./alerta/SelectorUnidades";

/** Rubro y unidad del formulario de la bandeja: campos de un GET. */
export function FiltrosRubroUnidad({
  id,
  rubros,
  elegidos,
  unidades,
}: {
  id: string;
  rubros: string[];
  elegidos: string[];
  unidades: Unidad[];
}) {
  const [marcados, setMarcados] = useState(elegidos);
  const [elegidas, setElegidas] = useState(unidades);
  // Un rubro del enlace que ya no está en la base se puede desmarcar igual.
  const lista = [...new Set([...rubros, ...elegidos])];
  return (
    <details className="bsq-todo" open={elegidos.length + unidades.length > 0}>
      <summary className="lnk">Rubro y unidad compradora</summary>
      <fieldset className="tambien">
        <legend className="fl">
          Rubro <span className="opt">(opcional)</span>
        </legend>
        <p className="hint" id={`${id}-rubro-h`}>
          Rubro aproximado, deducido de los productos; no es la categoría
          oficial. Si eliges alguno, las compras sin rubro quedan fuera.
        </p>
        {lista.map((rubro) => (
          <label key={rubro} className="chk">
            <input
              type="checkbox"
              name="rubro"
              value={rubro}
              aria-describedby={`${id}-rubro-h`}
              checked={marcados.includes(rubro)}
              disabled={
                !marcados.includes(rubro) && marcados.length >= MAX_RUBROS
              }
              onChange={(e) =>
                setMarcados(
                  e.target.checked
                    ? [...marcados, rubro]
                    : marcados.filter((r) => r !== rubro),
                )
              }
            />
            {rubro}
          </label>
        ))}
      </fieldset>
      <SelectorUnidades
        id={`${id}-unidad`}
        name="unidad"
        elegidas={elegidas}
        onCambio={setElegidas}
      />
    </details>
  );
}
