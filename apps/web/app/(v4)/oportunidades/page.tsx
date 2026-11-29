import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Oportunidades",
  robots: { index: false },
};

/** Esqueleto: la bandeja, el detalle y la alerta llegan en los siguientes PR. */
export default function PaginaOportunidades() {
  return (
    <div className="esqueleto">
      <h1 className="t-page">Oportunidades</h1>
      <p className="mut">
        Aquí vas a ver cada mañana las compras abiertas de tu rubro en las que
        todavía puedes ofertar. Esta vista está en construcción.
      </p>
      <p>
        <Link className="lnk" href="/">
          Mientras tanto, busca procesos
        </Link>
      </p>
    </div>
  );
}
