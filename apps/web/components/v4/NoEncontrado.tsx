"use client";

import { urlGuatecompras } from "@radar-guatecompras/core/formato";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icono } from "./iconos";
import "@/app/(v4)/estados.css";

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
    );
  }
  const [, vista, nog] = coincidencia;
  return (
    <div className="estado">
      <p className="estado-etq">NOG no encontrado</p>
      <h1 className="t-page">
        El NOG <span className="estado-nog">{nog}</span> no está en Radar
      </h1>
      <p>Radar guarda {guarda(meses)} y carga una vez al día.</p>
      <div className="estado-acts">
        <a
          className="btn btn-pri"
          href={urlGuatecompras(nog ?? "")}
          target="_blank"
          rel="noopener"
        >
          Buscarlo en Guatecompras
          <Icono nombre="external" />
          <span className="sr"> (se abre en otra pestaña)</span>
        </a>
        <Link href={vista === "oportunidades" ? "/oportunidades" : "/analisis"}>
          Volver
        </Link>
      </div>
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
