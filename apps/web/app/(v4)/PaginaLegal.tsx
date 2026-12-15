import type { ReactNode } from "react";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import "@/app/tokens.css";
import "@/app/v4.css";

/** Fecha de la última versión de privacidad y términos. */
export const VIGENTE_DESDE = "15 de diciembre de 2026";

/**
 * Buzón para pedir que borremos datos o preguntar por estas páginas.
 * Otto confirma que recibe correo antes de publicar.
 */
export const CONTACTO = "alertas@radarguatecompras.com";

/** Marco de Privacidad y Términos: texto corrido, una columna legible. */
export async function PaginaLegal({
  titulo,
  children,
}: {
  titulo: string;
  children: ReactNode;
}) {
  return (
    <MarcoV4 actualizacion={await leerActualizacionSegura()} atrasada={false}>
      <article className="legal">
        <h1 className="t-page">{titulo}</h1>
        <p className="t-sm mut">Vigente desde el {VIGENTE_DESDE}.</p>
        {children}
      </article>
    </MarcoV4>
  );
}
