import { AlertasPie } from "./AlertasPie";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatoDia } from "@radar-guatecompras/core/formato";
import { Encabezado, Marca } from "./Encabezado";

export type Modulo = "op" | "an";

export function MarcoV4({
  children,
  anchoCompleto = false,
  modulo,
  actualizacion,
  atrasada,
}: {
  anchoCompleto?: boolean;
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
      <div className="franja" role="region" aria-label="Fuente de datos">
        Datos abiertos de Guatecompras<span> · Proyecto independiente</span>
        {fecha && <> · Última carga: {fecha}</>}
      </div>
      <Encabezado />
      <main
        className={anchoCompleto ? "pagina-completa" : "page"}
        id="contenido"
        tabIndex={-1}
      >
        {atrasada && fecha !== null && (
          <p className="strip">
            Datos al {fecha}. La actualización de hoy se atrasó; lo que ves
            puede no incluir compras de esta mañana.
          </p>
        )}
        {children}
      </main>
      <footer className="pie">
        <div className="columnas">
          <div>
            <Marca />
            <p>
              Concursos públicos abiertos de Guatemala, con lo que suelen
              adjudicar compras parecidas. Proyecto independiente: no es un
              sitio del Gobierno de Guatemala.
            </p>
          </div>
          <nav aria-label="Explorar">
            <h2>Explorar</h2>
            <Link href="/oportunidades">Oportunidades</Link>
            <Link href="/analisis">Análisis</Link>
            <AlertasPie />
            <a href="https://www.npmjs.com/package/radar-guatecompras-mcp">
              Servidor MCP
            </a>
          </nav>
          <nav aria-label="Transparencia">
            <h2>Transparencia</h2>
            <a href="/analisis#calc">Cómo calculamos las cifras</a>
            <a href="https://ocds.guatecompras.gt/descarga-datos">
              Datos abiertos OCDS
            </a>
            <a href="https://creativecommons.org/licenses/by/4.0/deed.es">
              Licencia CC BY 4.0
            </a>
          </nav>
          <nav aria-label="Proyecto">
            <h2>Proyecto</h2>
            <Link href="/privacidad">Privacidad</Link>
            <Link href="/terminos">Términos de uso</Link>
            <a href="https://github.com/ottooniel/radar-guatecompras">
              Código abierto (GitHub)
            </a>
          </nav>
        </div>
        <p>
          Las cifras describen datos publicados y no califican a ninguna entidad
          ni proveedor. Adjudicado no es pagado.
        </p>
      </footer>
    </div>
  );
}
