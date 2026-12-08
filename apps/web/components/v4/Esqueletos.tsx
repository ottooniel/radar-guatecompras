import type { CSSProperties, ReactNode } from "react";

/** Una barra gris del ancho dado; alto opcional (por omisión, una línea). */
function Barra({ ancho, alto }: { ancho: string; alto?: number }) {
  const estilo: CSSProperties = { width: ancho, height: alto };
  return <span className="sk" style={estilo} />;
}

/** Marco común: aria-busy, «Cargando…» para lectores, las barras ocultas y el aviso sin JavaScript. */
function Carga({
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

function Filas({ n, conMonto }: { n: number; conMonto?: boolean }) {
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

/** Bandeja (O1): título, pestañas y la lista de compras. */
export function EsqueletoBandeja() {
  return (
    <Carga titulo="Compras abiertas para tu negocio">
      <Barra ancho="min(28em, 90%)" />
      <div className="skl-tabs">
        <Barra ancho="6em" alto={32} />
        <Barra ancho="9em" alto={32} />
        <Barra ancho="7em" alto={32} />
      </div>
      <Filas n={6} conMonto />
    </Carga>
  );
}

/** Detalle (O2): volver, estado, título, quién compra y los datos clave. */
export function EsqueletoDetalle() {
  return (
    <Carga tituloSinJs="Detalle de la compra">
      <Barra ancho="12em" />
      <Barra ancho="10em" />
      <Barra ancho="min(30em, 95%)" alto={28} />
      <Barra ancho="min(22em, 70%)" alto={28} />
      <Barra ancho="min(26em, 85%)" />
      <div className="skl-botones">
        <Barra ancho="9em" alto={44} />
        <Barra ancho="9em" alto={44} />
      </div>
      <div className="skl-datos">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i}>
            <Barra ancho="8em" />
            <Barra ancho="12em" alto={20} />
          </div>
        ))}
      </div>
    </Carga>
  );
}

/** Explorar (A1): pregunta, fichas, cifras y tabla. */
export function EsqueletoExplorar() {
  return (
    <Carga titulo="Analiza compras públicas">
      <Barra ancho="min(40em, 100%)" alto={44} />
      <div className="skl-botones">
        <Barra ancho="8em" alto={32} />
        <Barra ancho="10em" alto={32} />
        <Barra ancho="6em" alto={32} />
      </div>
      <div className="skl-datos">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i}>
            <Barra ancho="7em" />
            <Barra ancho="5em" alto={30} />
          </div>
        ))}
      </div>
      <Filas n={5} />
    </Carga>
  );
}

/** Proceso (A2): volver, título, entidad y la ficha del proceso. */
export function EsqueletoProceso() {
  return (
    <Carga tituloSinJs="Ficha del proceso">
      <Barra ancho="10em" />
      <Barra ancho="min(30em, 95%)" alto={28} />
      <Barra ancho="min(20em, 70%)" alto={28} />
      <Barra ancho="min(24em, 80%)" />
      <div className="skl-datos">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i}>
            <Barra ancho="8em" />
            <Barra ancho="10em" alto={20} />
          </div>
        ))}
      </div>
    </Carga>
  );
}
