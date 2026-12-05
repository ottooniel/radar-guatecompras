"use client";

import type { VistaBandeja } from "@radar-guatecompras/core/parametros";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type KeyboardEvent } from "react";
import { useGuardadas } from "./guardadas";
import { Pendiente } from "./Pendiente";

export interface Pestana {
  vista: VistaBandeja;
  href: string;
  /** `null` en «Guardadas»: la cuenta vive en el navegador. */
  n: number | null;
}

const TEXTOS: Record<VistaBandeja, { texto: string; extra: string }> = {
  nuevas: { texto: "Nuevas", extra: "" },
  todas: { texto: "Todas", extra: " las abiertas" },
  guardadas: { texto: "Guardadas", extra: "" },
};

/** Flechas, Inicio y Fin entre pestañas (patrón de pestañas de ARIA). */
export function alTeclear(evento: KeyboardEvent<HTMLAnchorElement>): void {
  if (evento.key === " ") {
    evento.preventDefault();
    evento.currentTarget.click();
    return;
  }
  const pestanas = [
    ...(evento.currentTarget
      .closest("[role=tablist]")
      ?.querySelectorAll<HTMLElement>("[role=tab]") ?? []),
  ];
  const i = pestanas.indexOf(evento.currentTarget);
  const n = pestanas.length;
  const destinos: Record<string, number> = {
    ArrowRight: (i + 1) % n,
    ArrowLeft: (i - 1 + n) % n,
    Home: 0,
    End: n - 1,
  };
  const destino = pestanas[destinos[evento.key] ?? -1];
  if (destino !== undefined) {
    evento.preventDefault();
    destino.focus();
    destino.click();
  }
}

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
    <div className="tabs" role="tablist" aria-label="Qué compras ver">
      {pestanas.map(({ vista, href, n }) => {
        const { texto, extra } = TEXTOS[vista];
        const cuenta = n ?? guardadas?.length;
        return (
          <Link
            key={vista}
            id={`pestana-${vista}`}
            className="tab"
            role="tab"
            href={vista === "guardadas" ? conNogs(href, actuales ?? "") : href}
            scroll={false}
            prefetch={false}
            aria-selected={vista === activa}
            aria-controls="panel-compras"
            tabIndex={vista === activa ? 0 : -1}
            onKeyDown={alTeclear}
          >
            <Pendiente zona="panel-compras" />
            {texto}
            <span className="tx">{extra}</span>
            {cuenta !== undefined && (
              <span className="n">{cuenta.toLocaleString("en-US")}</span>
            )}
          </Link>
        );
      })}
    </div>
  );
}

function conNogs(href: string, nogs: string): string {
  return nogs === "" ? href : `${href}&nog=${nogs}`;
}
