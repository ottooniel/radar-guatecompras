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
          Fuente: datos abiertos OCDS de{" "}
          <a href="https://ocds.guatecompras.gt/descarga-datos">Guatecompras</a>
          , licencia{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/deed.es">
            CC BY 4.0
          </a>
          . Sitio independiente, no oficial.{" "}
          {actualizacion === undefined
            ? ""
            : fecha === null
              ? "Sin fecha de actualización."
              : `Datos al ${fecha}.`}
        </p>
        <p className="foot-legal">
          <Link href="/privacidad">Privacidad</Link>
          <Link href="/terminos">Términos de uso</Link>
        </p>
      </footer>
    </div>
  );
}
