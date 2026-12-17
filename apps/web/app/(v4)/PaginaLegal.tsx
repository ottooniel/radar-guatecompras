import type { ReactNode } from "react";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import "@/app/tokens.css";
import "@/app/v4.css";

/**
 * Fecha de la versión vigente de Privacidad y Términos. Se cambia a mano el
 * día que se publica un cambio en estas páginas.
 */
export const VIGENTE_DESDE = "16 de diciembre de 2026";

/** Quien responde por Radar y por los datos de las alertas. */
export const RESPONSABLE = "Ottoniel Menéndez";

/**
 * Marco de Privacidad y Términos: texto corrido, una columna legible. Sin
 * consulta a la base: el contenido es fijo. (El layout raíz es force-dynamic,
 * así que igual se arma en cada visita, pero sin tocar Postgres. La 404 del
 * raíz viaja en estos datos y tampoco consulta la base.)
 */
export function PaginaLegal({
  titulo,
  children,
}: {
  titulo: string;
  children: ReactNode;
}) {
  return (
    <MarcoV4 actualizacion={undefined} atrasada={false}>
      <article className="legal">
        <h1 className="t-page">{titulo}</h1>
        <p className="t-sm mut">Vigente desde el {VIGENTE_DESDE}.</p>
        {children}
      </article>
    </MarcoV4>
  );
}
