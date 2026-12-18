"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  type MouseEvent as ClicReact,
  useEffect,
  useRef,
  useState,
} from "react";
import { estadoAlmacen, useBusquedas } from "./busquedas-analisis";
import { Icono } from "./iconos";

export const VISTAS = [
  { href: "/oportunidades", texto: "Oportunidades" },
  { href: "/analisis", texto: "Análisis" },
] as const;

function enVista(ruta: string, href: string): boolean {
  return ruta === href || ruta.startsWith(`${href}/`);
}

/**
 * Encabezado del diseño v4.1: marca a la izquierda y las dos vistas. En
 * Inicio suma «Acerca de los datos» (desde 1000 px). En
 * Análisis suma «Búsquedas guardadas» y «Cómo se calcula» (bajo «Más» en
 * pantallas angostas).
 */
export function Encabezado() {
  const ruta = usePathname();
  const analisis = enVista(ruta, "/analisis");
  return (
    <header className="top">
      {/* Dentro del banner: axe (regla region) no depende de reconocerlo como
          enlace de salto. Es absoluto, no cuenta en el flex del encabezado. */}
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
        {ruta === "/" && (
          <a className="extra" href="#datos">
            Acerca de los datos
          </a>
        )}
        {analisis && <MenuAnalisis />}
      </nav>
    </header>
  );
}

function MenuAnalisis() {
  const [abierto, setAbierto] = useState(false);
  const busquedas = useBusquedas();
  const menu = useRef<HTMLDivElement>(null);
  /** El botón que abrió el menú: «Búsquedas guardadas» o «Más». */
  const boton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!abierto) {
      return;
    }
    const cerrar = (evento: KeyboardEvent | MouseEvent) => {
      if (evento instanceof KeyboardEvent && evento.key === "Escape") {
        setAbierto(false);
        boton.current?.focus();
      } else if (
        evento instanceof MouseEvent &&
        !menu.current?.parentElement?.contains(evento.target as Node)
      ) {
        setAbierto(false);
      }
    };
    document.addEventListener("keydown", cerrar);
    document.addEventListener("click", cerrar);
    return () => {
      document.removeEventListener("keydown", cerrar);
      document.removeEventListener("click", cerrar);
    };
  }, [abierto]);
  const alternar = (evento: ClicReact<HTMLButtonElement>) => {
    boton.current = evento.currentTarget;
    setAbierto(!abierto);
  };
  return (
    <>
      <button
        type="button"
        className="extra"
        aria-expanded={abierto}
        aria-controls="menu-busquedas"
        onClick={alternar}
      >
        Búsquedas guardadas
      </button>
      <Link className="extra" href="/analisis#calc">
        Cómo se calcula
      </Link>
      <button
        type="button"
        className="more-b"
        aria-expanded={abierto}
        aria-controls="menu-busquedas"
        aria-label="Más opciones"
        onClick={alternar}
      >
        Más
        <Icono nombre="down" />
      </button>
      {abierto && (
        <div
          className="pop"
          id="menu-busquedas"
          role="dialog"
          aria-label="Búsquedas guardadas"
          aria-describedby="nota-busquedas"
          ref={menu}
        >
          <Link
            className="more-only"
            href="/analisis#calc"
            onClick={() => setAbierto(false)}
          >
            Cómo se calcula
          </Link>
          <div className="sv">
            <p className="strong">Búsquedas guardadas</p>
            {/* El menú solo se abre en el cliente: localStorage ya existe. */}
            <p className="mut3" id="nota-busquedas">
              {NOTA_ALMACEN[estadoAlmacen()]}
            </p>
            {busquedas === null || busquedas.length === 0 ? (
              <p className="mut">
                Todavía no guardas búsquedas. Usa «Guardar búsqueda» en una
                consulta.
              </p>
            ) : (
              <ul>
                {busquedas.map((b) => (
                  <li key={b.consulta}>
                    <Link
                      className="it"
                      href={
                        b.consulta === ""
                          ? "/analisis"
                          : `/analisis?${b.consulta}`
                      }
                      onClick={() => setAbierto(false)}
                    >
                      {b.titulo}
                    </Link>
                    <p className="mut3">
                      Guardada el {fechaGuardada(b.guardada)}
                      {b.corte === null ? "" : ` · datos al ${b.corte}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const NOTA_ALMACEN = {
  ok: "Se guardan solo en este navegador.",
  lleno:
    "No hubo espacio para guardar la última búsqueda. Las de esta lista siguen guardadas en este navegador.",
  bloqueado: "Este navegador no deja guardar búsquedas.",
} as const;

function fechaGuardada(iso: string): string {
  const fecha = new Date(iso);
  return Number.isNaN(fecha.getTime())
    ? "día no registrado"
    : fecha.toLocaleDateString("es-GT", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "America/Guatemala",
      });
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
