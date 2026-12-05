import { buscarAbiertas } from "@radar-guatecompras/core/oportunidades";
import {
  leerBandeja,
  MAX_GUARDADAS,
  TAMANO_PAGINA,
} from "@radar-guatecompras/core/parametros";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Bandeja, BandejaInvalida } from "@/components/v4/Bandeja";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import { leerAhora } from "@/lib/ahora";
import { obtenerPool } from "@/lib/db";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import "./bandeja.css";

export const metadata: Metadata = {
  title: "Oportunidades",
  robots: { index: false },
};

export default async function PaginaOportunidades({
  searchParams,
}: {
  searchParams: ParametrosPagina;
}) {
  const ahora = leerAhora();
  const leido = leerBandeja(await aSearchParams(searchParams));
  if (!leido.ok) {
    return (
      <BandejaInvalida
        error={leido.error}
        actualizacion={await leerActualizacionSegura()}
        ahora={ahora}
      />
    );
  }
  const { busqueda } = leido;
  // Un número de NOG solo: su detalle, que sabe decir si no está en Radar.
  if (/^\d{7,9}$/.test(busqueda.q ?? "")) {
    redirect(`/oportunidades/${busqueda.q}`);
  }
  const pool = obtenerPool();
  const enGuardadas = busqueda.vista === "guardadas";
  const [pagina, guardadas, actualizacion] = await Promise.all([
    buscarAbiertas(pool, {
      q: busqueda.q,
      departamentos: busqueda.departamentos,
      excluir: busqueda.excluir,
      soloNuevas: busqueda.vista === "nuevas",
      pagina: busqueda.pagina,
      // En «Guardadas» solo hacen falta los conteos de las otras pestañas.
      limit: enGuardadas ? 0 : TAMANO_PAGINA,
      ahora,
    }),
    enGuardadas
      ? buscarAbiertas(pool, {
          nogs: busqueda.nogs,
          pagina: 1,
          limit: MAX_GUARDADAS,
          ahora,
        })
      : null,
    leerActualizacionSegura(),
  ]);
  return (
    <Bandeja
      busqueda={busqueda}
      pagina={pagina}
      guardadas={guardadas}
      tamano={TAMANO_PAGINA}
      actualizacion={actualizacion}
      ahora={ahora}
    />
  );
}
