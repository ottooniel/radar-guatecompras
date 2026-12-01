import Link from "next/link";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import "./tokens.css";
import "./v4.css";

export default async function PaginaNoEncontrada() {
  return (
    <MarcoV4 actualizacion={await leerActualizacionSegura()} atrasada={false}>
      <div className="esqueleto">
        <h1 className="t-page">Página no encontrada</h1>
        <p className="mut">Esa dirección no existe.</p>
        <p>
          <Link className="lnk" href="/">
            Volver a la búsqueda
          </Link>
        </p>
      </div>
    </MarcoV4>
  );
}
