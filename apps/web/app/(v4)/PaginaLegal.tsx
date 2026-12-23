import type { ReactNode } from "react";
import Link from "next/link";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import "@/app/tokens.css";
import "@/app/v4.css";
import "./legal.css";

/**
 * Fecha de la versión vigente de Privacidad y Términos. Se cambia a mano el
 * día que se publica un cambio en estas páginas.
 */
export const VIGENTE_DESDE = "16 de diciembre de 2026";

/** Quien responde por Radar y por los datos de las alertas. */
export const RESPONSABLE = "Ottoniel Menéndez";

export type DocumentoLegal = "privacidad" | "terminos";

export type SeccionLegal = {
  id: string;
  titulo: string;
};

const DOCUMENTOS = [
  { id: "privacidad", href: "/privacidad", titulo: "Privacidad" },
  { id: "terminos", href: "/terminos", titulo: "Términos de uso" },
] as const;

/**
 * Marco de Privacidad y Términos: navegación de documentos y secciones, y
 * una columna de lectura. Sin consulta a la base: el contenido es fijo. (El
 * layout raíz es force-dynamic, así que igual se arma en cada visita, pero
 * sin tocar Postgres. La 404 del raíz viaja en estos datos y tampoco
 * consulta la base.)
 */
export function PaginaLegal({
  titulo,
  documento,
  secciones,
  children,
}: {
  titulo: string;
  documento: DocumentoLegal;
  secciones: readonly SeccionLegal[];
  children: ReactNode;
}) {
  return (
    <MarcoV4 actualizacion={undefined} atrasada={false}>
      <div className="legal">
        <nav className="legal-nav" aria-label="Documentos legales">
          <p className="legal-ojo">Legal</p>
          <ul>
            {DOCUMENTOS.map((doc) => (
              <li key={doc.id}>
                <Link
                  href={doc.href}
                  aria-current={doc.id === documento ? "page" : undefined}
                >
                  {doc.titulo}
                </Link>
                {doc.id === documento ? (
                  <ul className="legal-secs">
                    {secciones.map((seccion) => (
                      <li key={seccion.id}>
                        <a href={`#${seccion.id}`}>{seccion.titulo}</a>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </nav>
        <article className="legal-read">
          <div className="legal-mob">
            <nav className="legal-docs" aria-label="Documentos legales">
              {DOCUMENTOS.map((doc) => (
                <Link
                  key={doc.id}
                  href={doc.href}
                  aria-current={doc.id === documento ? "page" : undefined}
                >
                  {doc.titulo}
                </Link>
              ))}
            </nav>
            <details className="legal-indice">
              <summary>
                En esta página
                <span className="legal-chevron" aria-hidden="true" />
              </summary>
              <ol>
                {secciones.map((seccion) => (
                  <li key={seccion.id}>
                    <a href={`#${seccion.id}`}>{seccion.titulo}</a>
                  </li>
                ))}
              </ol>
            </details>
          </div>
          <h1 className="t-page">{titulo}</h1>
          <p className="legal-upd">Vigente desde el {VIGENTE_DESDE}.</p>
          {children}
        </article>
      </div>
    </MarcoV4>
  );
}
