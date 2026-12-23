import type { CSSProperties, ReactNode } from "react";

/** Una barra gris del ancho dado; alto opcional (por omisión, una línea). */
export function Barra({ ancho, alto }: { ancho: string; alto?: number }) {
  const estilo: CSSProperties = { width: ancho, height: alto };
  return <span className="sk" style={estilo} />;
}

/** Marco común: aria-busy, «Cargando…» para lectores, las barras ocultas y el aviso sin JavaScript. */
export function Carga({
  titulo,
  tituloSinJs = titulo,
  children,
}: {
  titulo?: string;
  /** Título del aviso sin JavaScript cuando la carga no muestra uno (el
      detalle y la ficha aún no saben el nombre de la compra). */
  tituloSinJs?: string;
  children: ReactNode;
}) {
  return (
    <>
      {/* Sin JavaScript, el contenido transmitido no reemplaza este esqueleto
          (loading.tsx): se esconde el esqueleto con su «Cargando…» y
          aria-busy, y queda solo el aviso. */}
      <noscript>
        <style>{".rg .sk-carga{display:none}"}</style>
        {/* Sin JavaScript este es el único título: h1. Con JavaScript el
            navegador no lo lee (noscript es texto). */}
        {tituloSinJs !== undefined && <h1 className="t-page">{tituloSinJs}</h1>}
        <p className="t-sm aviso-js">Esta página necesita JavaScript.</p>
      </noscript>
      <div className="sk-carga" aria-busy="true">
        {titulo !== undefined && (
          // No es h1: durante la carga el único h1 es el de la página.
          <p className="t-page" aria-hidden="true">
            {titulo}
          </p>
        )}
        <p className="sr" role="status">
          Cargando…
        </p>
        <div className="skl" aria-hidden="true">
          {children}
        </div>
      </div>
    </>
  );
}

export function Filas({ n, conMonto }: { n: number; conMonto?: boolean }) {
  return (
    <ul className="skl-filas">
      {Array.from({ length: n }, (_, i) => (
        <li key={i}>
          <Barra ancho="7em" />
          <Barra ancho={i % 2 === 0 ? "92%" : "78%"} alto={18} />
          <Barra ancho="60%" />
          {conMonto === true && <Barra ancho="9em" />}
        </li>
      ))}
    </ul>
  );
}
