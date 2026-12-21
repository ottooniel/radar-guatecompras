"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { TAMANOS_UI, paginasDe } from "@/lib/pagina-ui";
import { Pendiente, useZonaOcupada } from "./Pendiente";
import { SelectCustom } from "./SelectCustom";

export function Paginacion({
  pagina,
  total,
  tamano,
  anterior,
  siguiente,
  tamanos,
  zona,
}: {
  pagina: number;
  total: number;
  tamano: number;
  anterior: string | null;
  siguiente: string | null;
  /** URL de cada tamaño de página. */
  tamanos: { valor: string; href: string }[];
  zona: string;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  useZonaOcupada(zona, pendiente);
  const paginas = paginasDe(total, tamano);
  if (total <= TAMANOS_UI[0] && tamano === TAMANOS_UI[0]) {
    return null;
  }
  return (
    <nav className="pag" aria-label="Páginas">
      <div className="pag-t">
        <span className="t-sm mut" id={`${zona}-por-l`}>
          Por página
        </span>
        <SelectCustom
          id={`${zona}-por`}
          labelledBy={`${zona}-por-l`}
          value={String(tamano)}
          options={TAMANOS_UI.map((n) => ({
            valor: String(n),
            nombre: String(n),
          }))}
          onChange={(valor) => {
            const destino = tamanos.find((t) => t.valor === valor)?.href;
            if (destino !== undefined) {
              startTransition(() => {
                router.push(destino, { scroll: false });
              });
            }
          }}
        />
      </div>
      <p className="pag-n t-sm">
        Página {pagina.toLocaleString("en-US")} de{" "}
        {paginas.toLocaleString("en-US")}
      </p>
      <div className="pag-b">
        {anterior !== null ? (
          <Link className="lnk" href={anterior} prefetch={false}>
            ← Anterior
            <Pendiente zona={zona} />
          </Link>
        ) : (
          <span className="mut">← Anterior</span>
        )}
        {siguiente !== null ? (
          <Link className="lnk" href={siguiente} prefetch={false}>
            Siguiente →
            <Pendiente zona={zona} />
          </Link>
        ) : (
          <span className="mut">Siguiente →</span>
        )}
      </div>
    </nav>
  );
}
