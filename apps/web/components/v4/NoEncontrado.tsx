"use client";

import { urlGuatecompras } from "@radar-guatecompras/core/formato";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icono } from "./iconos";

const CON_NOG = /^\/(oportunidades|analisis\/proceso)\/([1-9]\d{0,17})\/?$/;

/**
 * 404 de las dos vistas. Con un NOG válido que no está, lo dice y ofrece
 * buscarlo en Guatecompras; si no, la página no existe. Cliente: not-found
 * no recibe los parámetros de la ruta.
 */
export function NoEncontrado({ meses }: { meses: number | null }) {
  const coincidencia = CON_NOG.exec(usePathname());
  if (coincidencia === null) {
    return (
      <div className="estado">
        <h1 className="t-page">Página no encontrada</h1>
        <p className="mut">Esa dirección no existe.</p>
        <p>
          <Link className="lnk" href="/">
            Volver al inicio
          </Link>
        </p>
      </div>
    );
  }
  const [, vista, nog] = coincidencia;
  return (
    <div className="estado">
      <h1 className="t-page">El NOG {nog} no está en Radar</h1>
      <p className="mut">
        Radar guarda {guarda(meses)} y carga una vez al día.
      </p>
      <p>
        <a
          className="lnk hit"
          href={urlGuatecompras(nog ?? "")}
          target="_blank"
          rel="noopener"
        >
          Buscarlo en Guatecompras
          <Icono nombre="external" />
          <span className="sr"> (se abre en otra pestaña)</span>
        </a>
      </p>
      <p>
        <Link
          className="lnk hit"
          href={vista === "oportunidades" ? "/oportunidades" : "/analisis"}
        >
          Volver
        </Link>
      </p>
    </div>
  );
}

/** Con `null` (la base no responde) o 0, sin número. */
export function guarda(meses: number | null): string {
  return meses === null || meses === 0
    ? "los últimos meses"
    : meses === 1
      ? "el último mes"
      : `los últimos ${meses} meses`;
}
