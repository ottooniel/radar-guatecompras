import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Análisis",
  robots: { index: false },
};

/** Esqueleto: Explorar y la ficha de proceso llegan en los siguientes PR. */
export default function PaginaAnalisis() {
  return (
    <div className="esqueleto">
      <h1 className="t-page">Análisis</h1>
      <p className="mut">
        Aquí vas a poder preguntar en español por tiempos, ofertas y montos de
        las compras públicas, con el NOG de cada cifra. Esta vista está en
        construcción.
      </p>
      <p>
        <Link className="lnk" href="/">
          Mientras tanto, busca procesos
        </Link>
      </p>
    </div>
  );
}
