"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type ComponentProps, type MouseEvent } from "react";
import { Navegando, PasarFoco, useZonaOcupada } from "./Pendiente";

const CAMPOS = ["q", "departamento", "excluir", "rubro", "unidad"];

type OpcionesFiltro = {
  modalidadesSiBusca?: readonly string[];
  usarQDelEnlace?: boolean;
};

/** `href` con lo que dice ahora el formulario de búsqueda, enviado o no. */
export function conLoEscrito(
  href: string,
  { modalidadesSiBusca, usarQDelEnlace }: OpcionesFiltro = {},
): string {
  const form = document.querySelector<HTMLFormElement>("form.bsq");
  if (form === null) {
    return href;
  }
  const [ruta, consulta] = href.split("?");
  const search = new URLSearchParams();
  for (const [clave, valor] of new FormData(form)) {
    if (
      CAMPOS.includes(clave) &&
      typeof valor === "string" &&
      valor.trim() !== ""
    ) {
      search.append(clave, valor.trim());
    }
  }
  const destino = new URLSearchParams(consulta);
  if (usarQDelEnlace && destino.has("q")) {
    search.set("q", destino.get("q")!);
  }
  // Solo al crear una alerta desde «Todas»: el primer filtro activa las
  // cuatro modalidades y borrar el último recupera las predeterminadas.
  if (modalidadesSiBusca !== undefined) {
    destino.delete("modalidad");
    if (search.size > 0) {
      for (const modalidad of modalidadesSiBusca) {
        destino.append("modalidad", modalidad);
      }
    }
  }
  // El grupo y la página son de la búsqueda en que se abrieron: con otros
  // filtros, salen.
  const filtros = (de: URLSearchParams) =>
    JSON.stringify(CAMPOS.map((campo) => de.getAll(campo).sort()));
  if (filtros(search) !== filtros(destino)) {
    destino.delete("grupo");
    destino.delete("pagina");
  }
  for (const [clave, valor] of destino) {
    if (!CAMPOS.includes(clave)) {
      search.append(clave, valor);
    }
  }
  return search.size > 0 ? `${ruta}?${search}` : ruta!;
}

/**
 * Un enlace de la bandeja que se lleva lo escrito y no enviado, también al
 * abrirlo en otra pestaña. Sin JavaScript lleva la última búsqueda.
 */
export function EnlaceFiltro({
  href,
  zona,
  modalidadesSiBusca,
  usarQDelEnlace,
  children,
  ...resto
}: Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> &
  OpcionesFiltro & {
    href: string;
    zona?: string;
  }) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  useZonaOcupada(zona ?? "", pendiente);
  const armado = () =>
    conLoEscrito(href, { modalidadesSiBusca, usarQDelEnlace });
  // En otra pestaña navega el navegador, con el `href` que tenga el enlace.
  const armar = (e: MouseEvent<HTMLAnchorElement>) => {
    e.currentTarget.href = armado();
  };
  return (
    <Link
      {...resto}
      href={href}
      onClick={armar}
      onAuxClick={armar}
      onContextMenu={armar}
      onNavigate={(e) => {
        const destino = armado();
        if (destino !== href) {
          e.preventDefault();
          startTransition(() =>
            router.push(destino, { scroll: resto.scroll ?? true }),
          );
        }
      }}
    >
      <Navegando value={pendiente}>
        {children}
        {/* Después de `children`: si traen su PasarFoco, manda el suyo. */}
        {zona !== undefined && <PasarFoco />}
      </Navegando>
    </Link>
  );
}
