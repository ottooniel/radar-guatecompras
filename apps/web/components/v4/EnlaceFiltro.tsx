"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type ComponentProps } from "react";
import { useZonaOcupada } from "./Pendiente";

const CAMPOS = ["q", "departamento", "excluir", "rubro", "unidad"];

/** `href` con lo que dice ahora el formulario de búsqueda, enviado o no. */
export function conLoEscrito(href: string): string {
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
  for (const [clave, valor] of new URLSearchParams(consulta)) {
    if (!CAMPOS.includes(clave)) {
      search.append(clave, valor);
    }
  }
  return search.size > 0 ? `${ruta}?${search}` : ruta!;
}

/**
 * Un enlace de la bandeja que se lleva lo escrito y no enviado. Sin JavaScript
 * o en otra pestaña es el enlace de siempre, con la última búsqueda.
 */
export function EnlaceFiltro({
  href,
  zona,
  ...resto
}: Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  href: string;
  zona?: string;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  useZonaOcupada(zona ?? "", pendiente);
  return (
    <Link
      {...resto}
      href={href}
      onNavigate={(e) => {
        const destino = conLoEscrito(href);
        if (destino !== href) {
          e.preventDefault();
          startTransition(() =>
            router.push(destino, { scroll: resto.scroll ?? true }),
          );
        }
      }}
    />
  );
}
