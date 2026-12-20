import Link from "next/link";
import type { ReactNode } from "react";
import { formatoDia } from "@radar-guatecompras/core/formato";
import { Encabezado } from "./Encabezado";

export type Modulo = "op" | "an";

/**
 * Marco de las vistas v4.1. `modulo` fija el color primario de la vista:
 * jade en Oportunidades, añil en Análisis (tokens.css, [data-mod]).
 */
export function MarcoV4({
  children,
  modulo,
  actualizacion,
  atrasada,
}: {
  children: ReactNode;
  modulo?: Modulo;
  /** `undefined`: páginas fijas (Privacidad, Términos) que no hablan de datos. */
  actualizacion: string | null | undefined;
  /** La carga de hoy no llegó a tiempo (cargaAtrasada en lib/fechas). */
  atrasada: boolean;
}) {
  const fecha = actualizacion ? formatoDia(actualizacion) : null;
  return (
    <div className="rg" data-mod={modulo}>
      <Encabezado />
      <main className="page" id="contenido" tabIndex={-1}>
        {atrasada && fecha !== null && (
          <p className="strip">
            Datos al {fecha}. La actualización de hoy se atrasó; lo que ves
            puede no incluir compras de esta mañana.
          </p>
        )}
        {children}
      </main>
      <footer className="foot">
        <p>
          Datos abiertos de{" "}
          <a className="hit" href="https://ocds.guatecompras.gt/descarga-datos">
            Guatecompras
          </a>{" "}
          (estándar OCDS, licencia{" "}
          <a
            className="hit"
            href="https://creativecommons.org/licenses/by/4.0/deed.es"
          >
            CC BY 4.0
          </a>
          ),{" "}
          {actualizacion === undefined
            ? ""
            : fecha === null
              ? "sin fecha de actualización. "
              : `datos al ${fecha}. `}
          Radar es independiente: no es un sitio del Gobierno de Guatemala.
        </p>
        <p className="foot-lnk">
          <a href="/analisis#calc">Cómo calculamos las cifras</a>
          <Link href="/privacidad">Privacidad</Link>
          <Link href="/terminos">Términos de uso</Link>
        </p>
      </footer>
    </div>
  );
}
