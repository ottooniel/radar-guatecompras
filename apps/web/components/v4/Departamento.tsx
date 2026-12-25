"use client";

import { DEPARTAMENTOS } from "@radar-guatecompras/core/lugares";
import { useRouter } from "next/navigation";
import { useOptimistic, useRef, useTransition } from "react";
import { useZonaOcupada } from "./Pendiente";
import { SelectCustom } from "./SelectCustom";

/**
 * «Departamento» de la bandeja: al elegir se aplica, como «Orden», con todo lo
 * escrito en el formulario. Sin JS, con «Buscar».
 */
export function Departamento({
  id,
  labelledBy,
  actual,
}: {
  id: string;
  labelledBy: string;
  /** El de la URL. */
  actual: string;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [elegido, setElegido] = useOptimistic(actual);
  useZonaOcupada("panel-compras", pendiente);
  return (
    <div ref={caja}>
      <SelectCustom
        id={id}
        name="departamento"
        labelledBy={labelledBy}
        value={elegido}
        options={[
          { valor: "", nombre: "Todo el país" },
          ...DEPARTAMENTOS.map((departamento) => ({
            valor: departamento,
            nombre: departamento,
          })),
        ]}
        onChange={(valor) => {
          const formulario = caja.current?.closest("form");
          if (!formulario || valor === elegido) {
            return;
          }
          // El campo oculto ya trae `valor` (SelectCustom).
          const search = new URLSearchParams();
          for (const [clave, dato] of new FormData(formulario)) {
            if (typeof dato === "string" && dato.trim() !== "") {
              search.append(clave, dato);
            }
          }
          startTransition(() => {
            setElegido(valor);
            router.push(`/oportunidades?${search.toString()}`, {
              scroll: false,
            });
          });
        }}
      />
    </div>
  );
}
