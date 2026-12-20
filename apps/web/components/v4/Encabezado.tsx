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

/**
 * Encabezado: marca a la izquierda y las dos vistas, igual en todo el sitio.
 */
export function Encabezado() {
  const ruta = usePathname();
  return (
    <header className="top">
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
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

/** Logo v6.2: una regla con su banda y la mediana. */
function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1" y="1" width="22" height="22" rx="5" fill="#0F1A3D" />
      <path d="M5 15h14" stroke="#C9D0DC" strokeWidth="1.6" />
      <rect x="9" y="12.2" width="7" height="5.6" rx="1.2" fill="#E5F3EF" />
      <path
        d="M12.5 9v10"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
