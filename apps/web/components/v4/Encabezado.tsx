"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const VISTAS = [
  { href: "/oportunidades", texto: "Oportunidades" },
  { href: "/analisis", texto: "Análisis" },
] as const;

function enVista(ruta: string, href: string): boolean {
  return ruta === href || ruta.startsWith(`${href}/`);
}

/** Encabezado del diseño v4.1: marca a la izquierda y las dos vistas. */
export function Encabezado() {
  const ruta = usePathname();
  return (
    <header className="top">
      <Link className="brand" href="/">
        <Logo />
        <span>
          Radar<span className="full"> Guatecompras</span>
        </span>
      </Link>
      <nav className="nav" aria-label="Vistas">
        {VISTAS.map((vista) => (
          <Link
            key={vista.href}
            href={vista.href}
            aria-current={enVista(ruta, vista.href) ? "page" : undefined}
          >
            {vista.texto}
          </Link>
        ))}
      </nav>
    </header>
  );
}

function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M12 12l5.5-5.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="12" cy="12" r="2.6" fill="currentColor" />
    </svg>
  );
}
