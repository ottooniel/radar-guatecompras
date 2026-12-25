import { obtenerDetalleOportunidad } from "@radar-guatecompras/core/oportunidades";
import { leerBandeja, leerNog } from "@radar-guatecompras/core/parametros";
import { aTitulo } from "@radar-guatecompras/core/titulo";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { EsqueletoDetalle } from "@/components/v4/esqueletos/Detalle";
import { cache, Suspense } from "react";
import { Detalle } from "@/components/v4/Detalle";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import { leerAhora } from "@/lib/ahora";
import { obtenerPool } from "@/lib/db";
import { alertasAbiertas, urlCanonica } from "@/lib/env";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import "./detalle.css";

const detalleDe = cache(async (nog: string) =>
  obtenerDetalleOportunidad(obtenerPool(), nog, {
    ahora: leerAhora(),
    porProducto: true,
  }),
);

interface Props {
  params: Promise<{ nog: string }>;
  searchParams: ParametrosPagina;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const leido = leerNog((await params).nog);
  const detalle = leido.ok ? await detalleDe(leido.nog) : null;
  return {
    title:
      aTitulo(detalle?.ficha.titulo) ||
      (leido.ok ? `NOG ${leido.nog}` : "Compra"),
    robots: { index: false },
    alternates: leido.ok
      ? { canonical: `/oportunidades/${leido.nog}` }
      : undefined,
  };
}

// En una carga directa, React necesita JavaScript para sustituir el
// esqueleto de Suspense. Entregamos el documento completo y reservamos
// la transmisión progresiva para la navegación interna de Next.
export default async function PaginaDetalle(props: Props) {
  const contenido = <Contenido {...props} />;
  return (await headers()).get("sec-fetch-dest") === "empty" ? (
    <Suspense fallback={<EsqueletoDetalle />}>{contenido}</Suspense>
  ) : (
    contenido
  );
}

async function Contenido({ params, searchParams }: Props) {
  const leido = leerNog((await params).nog);
  if (!leido.ok) {
    notFound();
  }
  const detalle = await detalleDe(leido.nog);
  if (detalle === null) {
    notFound();
  }
  return (
    <Detalle
      detalle={detalle}
      ahora={leerAhora()}
      actualizacion={await leerActualizacionSegura()}
      volver={volverA(await aSearchParams(searchParams))}
      urlPagina={await urlAbsoluta(`/oportunidades/${leido.nog}`)}
      alertas={alertasAbiertas()}
    />
  );
}

/** Si llega desde la bandeja, vuelve a la misma búsqueda y pestaña. */
function volverA(search: URLSearchParams): { href: string; texto: string } {
  const leido = leerBandeja(search, "todas");
  if (!leido.ok || search.size === 0) {
    return { href: "/oportunidades", texto: "Volver a concursos abiertos" };
  }
  const { busqueda } = leido;
  const href = `/oportunidades?${search.toString()}`;
  if (busqueda.vista === "guardadas") {
    return { href, texto: "Volver a Guardados" };
  }
  if (busqueda.q !== null) {
    return { href, texto: `Volver a «${busqueda.q}»` };
  }
  const conBusqueda =
    busqueda.excluir !== null ||
    busqueda.departamentos.length + busqueda.modalidades.length > 0;
  return {
    href,
    texto: conBusqueda ? "Volver a tu búsqueda" : "Volver a concursos abiertos",
  };
}

/** Un Host raro no entra al mensaje: queda la ruta sola. */
async function urlAbsoluta(ruta: string): Promise<string> {
  return urlCanonica(ruta, await headers()) ?? ruta;
}
