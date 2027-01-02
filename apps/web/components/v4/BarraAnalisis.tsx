"use client";

import Link from "next/link";
import {
  type MouseEvent as ClicReact,
  useEffect,
  useRef,
  useState,
} from "react";
import { estadoAlmacen, useBusquedas } from "./busquedas-analisis";
import { EnlaceAResultados } from "./ExplorarCliente";

/**
 * Barra secundaria de Análisis: búsquedas guardadas y cómo se calcula.
 * El encabezado global queda igual en todo el sitio.
 */
export function BarraAnalisis() {
  // null: todavía no se abre. Después solo se oculta: el enlace pulsado tiene
  // que seguir ahí para saber si su navegación se canceló.
  const [abierto, setAbierto] = useState<boolean | null>(null);
  const busquedas = useBusquedas();
  const menu = useRef<HTMLDivElement>(null);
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
  // El enlace pulsado desaparece: sin esto, el foco caería en <body>. Si la
  // persona ya está en otro control, se queda ahí.
  const elegir = () => {
    const foco = document.activeElement;
    if (foco === document.body || menu.current?.contains(foco)) {
      boton.current?.focus({ preventScroll: true });
    }
    setAbierto(false);
  };
  const alternar = (evento: ClicReact<HTMLButtonElement>) => {
    boton.current = evento.currentTarget;
    setAbierto(!abierto);
  };
  return (
    <div className="barra-an">
      <button
        type="button"
        className="lnk"
        aria-expanded={abierto === true}
        aria-controls="menu-busquedas"
        onClick={alternar}
      >
        Búsquedas guardadas
      </button>
      <Link className="lnk" href="/analisis#calc">
        Cómo se calcula
      </Link>
      {abierto !== null && (
        <div
          className="pop pop-an"
          id="menu-busquedas"
          hidden={!abierto}
          role="dialog"
          aria-label="Búsquedas guardadas"
          aria-describedby="nota-busquedas"
          ref={menu}
        >
          <div className="sv">
            <p className="strong">Búsquedas guardadas</p>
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
                    <EnlaceAResultados
                      className="it"
                      href={
                        b.consulta === ""
                          ? "/analisis?pestana=procesos"
                          : `/analisis?${b.consulta}`
                      }
                      onClick={elegir}
                    >
                      {b.titulo}
                    </EnlaceAResultados>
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
    </div>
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
