import {
  gruposDeNog,
  gruposParaFicha,
} from "@radar-guatecompras/core/compras-cercanas";
import { leerNog } from "@radar-guatecompras/core/parametros";
import { obtenerProcesoAnalisis } from "@radar-guatecompras/core/proceso-analisis";
import { aTitulo } from "@radar-guatecompras/core/titulo";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ProcesoAnalisis } from "@/components/v4/ProcesoAnalisis";
import { leerAhora } from "@/lib/ahora";
import { obtenerPool } from "@/lib/db";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import "./proceso.css";

const procesoDe = cache(async (nog: string) =>
  obtenerProcesoAnalisis(obtenerPool(), nog),
);

interface Props {
  params: Promise<{ nog: string }>;
  searchParams: ParametrosPagina;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const leido = leerNog((await params).nog);
  const proceso = leido.ok ? await procesoDe(leido.nog) : null;
  return {
    title:
      aTitulo(proceso?.ficha.titulo) ||
      (leido.ok ? `NOG ${leido.nog}` : "Proceso"),
    robots: { index: false },
    alternates: leido.ok
      ? { canonical: `/analisis/proceso/${leido.nog}` }
      : undefined,
  };
}

export default async function PaginaProceso({ params, searchParams }: Props) {
  const leido = leerNog((await params).nog);
  if (!leido.ok) {
    notFound();
  }
  const proceso = await procesoDe(leido.nog);
  if (proceso === null) {
    notFound();
  }
  // Uno por proveedor: el de mismo día; si solo está en uno de 7 días, ese.
  const cercanas = gruposParaFicha(await gruposDeNog(obtenerPool(), leido.nog));
  // Si llega desde el análisis con filtros, vuelve a ellos.
  const search = await aSearchParams(searchParams);
  return (
    <ProcesoAnalisis
      proceso={proceso}
      ahora={leerAhora()}
      cercanas={cercanas}
      volver={
        search.size === 0 ? "/analisis" : `/analisis?${search.toString()}`
      }
    />
  );
}
