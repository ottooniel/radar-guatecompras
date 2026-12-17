import Link from "next/link";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import "./tokens.css";
import "./v4.css";

/**
 * Next incluye esta 404 en los datos de cada visita, para poder mostrarla
 * sin otro viaje al servidor. No consulta la base: si lo hiciera, «Datos al»
 * viajaría también en Privacidad y Términos, que no tocan Postgres.
 */
export default function PaginaNoEncontrada() {
  return (
    <MarcoV4 actualizacion={undefined} atrasada={false}>
      <div className="esqueleto">
        <h1 className="t-page">Página no encontrada</h1>
        <p className="mut">Esa dirección no existe.</p>
        <p>
          <Link className="lnk" href="/">
            Volver al inicio
          </Link>
        </p>
      </div>
    </MarcoV4>
  );
}
