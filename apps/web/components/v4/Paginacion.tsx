"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { conLoEscrito, EnlaceFiltro } from "./EnlaceFiltro";
import { TAMANOS_UI, paginasDe } from "@/lib/pagina-ui";
import {
  Anuncio,
  Navegando,
  PasarFoco,
  Pendiente,
  useZonaOcupada,
} from "./Pendiente";
import { SelectCustom } from "./SelectCustom";

export function Paginacion({
  pagina,
  total,
  tamano,
  anterior,
  siguiente,
  tamanos,
  zona,
  conBusqueda = false,
}: {
  pagina: number;
  total: number;
  tamano: number;
  anterior: string | null;
  siguiente: string | null;
  /** URL de cada tamaño de página. */
  tamanos: { valor: string; href: string }[];
  zona: string;
  /** En la bandeja: se lleva lo escrito en la búsqueda y no enviado. */
  conBusqueda?: boolean;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  useZonaOcupada(zona, pendiente);
  const paginas = paginasDe(total, tamano);
  // Se anuncia si cambió la página y nada más: con otros filtros u otro tamaño
  // habla la vista. `tamanos` trae los filtros sin la página.
  const filtros = tamanos[0]?.href;
  const [visto, setVisto] = useState({ pagina, filtros, tamano, aviso: "" });
  if (
    visto.pagina !== pagina ||
    visto.filtros !== filtros ||
    visto.tamano !== tamano
  ) {
    const soloPagina = visto.filtros === filtros && visto.tamano === tamano;
    const aviso = `Página ${pagina.toLocaleString("en-US")} de ${paginas.toLocaleString("en-US")}`;
    setVisto({ pagina, filtros, tamano, aviso: soloPagina ? aviso : "" });
  }
  const Enlace = conBusqueda ? EnlaceFiltro : Link;
  // Con lo escrito navega EnlaceFiltro: `Pendiente` no lo ve.
  const ocupa = conBusqueda ? { zona } : {};
  if (total <= TAMANOS_UI[0] && tamano === TAMANOS_UI[0]) {
    return null;
  }
  return (
    <nav className="pag" aria-label="Páginas">
      {/* «Por página» se va con el paginador si todo cabe. */}
      <Navegando value={pendiente}>
        <PasarFoco />
      </Navegando>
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
                router.push(conBusqueda ? conLoEscrito(destino) : destino, {
                  scroll: false,
                });
              });
            }
          }}
        />
      </div>
      <p className="pag-n t-sm">
        Página {pagina.toLocaleString("en-US")} de{" "}
        {paginas.toLocaleString("en-US")}
      </p>
      <p className="sr" role="status">
        <Anuncio key={pagina} texto={visto.aviso} zona={zona} />
      </p>
      <div className="pag-b">
        {anterior !== null ? (
          <Enlace className="lnk" href={anterior} prefetch={false} {...ocupa}>
            ← Anterior
            <Pendiente zona={zona} />
            <PasarFoco a={`${zona}-anterior`} />
          </Enlace>
        ) : (
          <span
            className="mut"
            id={`${zona}-anterior`}
            role="link"
            aria-disabled="true"
            tabIndex={-1}
          >
            ← Anterior
          </span>
        )}
        {siguiente !== null ? (
          <Enlace className="lnk" href={siguiente} prefetch={false} {...ocupa}>
            Siguiente →
            <Pendiente zona={zona} />
            <PasarFoco a={`${zona}-siguiente`} />
          </Enlace>
        ) : (
          <span
            className="mut"
            id={`${zona}-siguiente`}
            role="link"
            aria-disabled="true"
            tabIndex={-1}
          >
            Siguiente →
          </span>
        )}
      </div>
    </nav>
  );
}
