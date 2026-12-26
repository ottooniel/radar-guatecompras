"use client";

import type { OrdenBandeja } from "@radar-guatecompras/core/parametros";
import { useRouter } from "next/navigation";
import { useRef, useTransition } from "react";
import { conLoEscrito } from "./EnlaceFiltro";
import { useZonaOcupada } from "./Pendiente";
import { SelectCustom } from "./SelectCustom";

/**
 * «Orden: Más relevantes / Más recientes / Cierre más próximo» (v6.2). Es un GET con la búsqueda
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
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  useZonaOcupada("panel-compras", pendiente);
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
        value={actual}
        options={[
          { valor: "relevancia", nombre: "Más relevantes" },
          { valor: "recientes", nombre: "Más recientes" },
          { valor: "cierre", nombre: "Cierre más próximo" },
        ]}
        onChange={(valor) => {
          const search = new URLSearchParams(campos);
          search.set("orden", valor);
          startTransition(() => {
            router.push(conLoEscrito(`/oportunidades?${search.toString()}`), {
              scroll: false,
            });
          });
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
