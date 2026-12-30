"use client";

import type { VistaBandeja } from "@radar-guatecompras/core/parametros";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { EnlaceFiltro } from "./EnlaceFiltro";
import { useGuardadas } from "./guardadas";
import { Pendiente } from "./Pendiente";

export interface Pestana {
  vista: VistaBandeja;
  href: string;
  /** `null` en «Guardadas»: la cuenta vive en el navegador. */
  n: number | null;
}

const TEXTOS: Record<VistaBandeja, { texto: string; extra: string }> = {
  nuevas: { texto: "Nuevos", extra: "" },
  todas: { texto: "Abiertos", extra: "" },
  guardadas: { texto: "Guardados", extra: "" },
};

export function Pestanas({
  pestanas,
  activa,
  nogs,
}: {
  pestanas: Pestana[];
  activa: VistaBandeja;
  /** NOG que ya pidió la página en «Guardadas». */
  nogs: string[];
}) {
  const router = useRouter();
  const guardadas = useGuardadas();
  const base = pestanas.find((p) => p.vista === "guardadas")?.href ?? "";
  const pedidas = nogs.join(",");
  const actuales = guardadas?.join(",");

  // El servidor no ve localStorage: en «Guardadas», los NOG viajan en la URL.
  useEffect(() => {
    if (
      activa === "guardadas" &&
      actuales !== undefined &&
      actuales !== pedidas
    ) {
      router.replace(conNogs(base, actuales), { scroll: false });
    }
  }, [activa, actuales, pedidas, base, router]);

  return (
    // Cada pestaña es otra URL: navegación con aria-current, no tablist.
    <nav className="tabs segmentado" aria-label="Qué concursos ver">
      {pestanas.map(({ vista, href, n }) => {
        const { texto, extra } = TEXTOS[vista];
        const cuenta = n ?? guardadas?.length;
        return (
          <EnlaceFiltro
            key={vista}
            zona="panel-compras"
            className="tab"
            href={vista === "guardadas" ? conNogs(href, actuales ?? "") : href}
            scroll={false}
            prefetch={false}
            aria-current={vista === activa ? "page" : undefined}
            // Como en Análisis: sin esto, NVDA junta el nombre y el número.
            aria-label={
              cuenta === undefined
                ? undefined
                : `${texto} ${cuenta.toLocaleString("en-US")}`
            }
          >
            <Pendiente zona="panel-compras" />
            {texto}
            <span className="tx">{extra}</span>{" "}
            {cuenta !== undefined && (
              <span className="n">{cuenta.toLocaleString("en-US")}</span>
            )}
          </EnlaceFiltro>
        );
      })}
    </nav>
  );
}

function conNogs(href: string, nogs: string): string {
  return nogs === "" ? href : `${href}&nog=${nogs}`;
}
