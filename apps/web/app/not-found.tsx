import Link from "next/link";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import "./tokens.css";
import "./v4.css";
import "./(v4)/estados.css";

/**
 * Next incluye esta 404 en los datos de cada visita, para poder mostrarla
 * sin otro viaje al servidor. No consulta la base: si lo hiciera, «Datos al»
 * viajaría también en Privacidad y Términos, que no tocan Postgres.
 */
export default function PaginaNoEncontrada() {
  return (
    <MarcoV4 actualizacion={undefined} atrasada={false}>
      <div className="estado">
        <p className="estado-etq">Error 404</p>
        <h1 className="t-page">No encontramos esta página</h1>
        <p>Si escribiste la dirección a mano, revisa que esté bien.</p>
        <p>Si entraste desde un enlace, puede que ya no exista.</p>
        <div className="estado-acts">
          <Link className="btn btn-pri" href="/oportunidades">
            Ir a Oportunidades
          </Link>
          <Link href="/">Volver al Inicio</Link>
        </div>
      </div>
    </MarcoV4>
  );
}
