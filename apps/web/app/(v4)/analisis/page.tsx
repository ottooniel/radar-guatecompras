import {
  agruparPor,
  GRUPOS_POR_PAGINA,
  histogramaDias,
  leerAnalisis,
  opcionesAnalisis,
  procesosAnalisis,
  PROCESOS_POR_PAGINA,
  resumenAnalisis,
} from "@radar-guatecompras/core/analisis";
import {
  contarGruposCercanos,
  gruposCercanos,
} from "@radar-guatecompras/core/compras-cercanas";
import { formatoFecha } from "@radar-guatecompras/core/formato";
import type { Metadata } from "next";
import {
  Explorar,
  ExplorarInvalido,
  type TablaAnalisis,
} from "@/components/v4/Explorar";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import { obtenerPool } from "@/lib/db";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import "./explorar.css";

export const metadata: Metadata = {
  title: "Análisis",
  robots: { index: false },
};

/** Explorar (A1-Explorar.dc.html): filtros, cifras, histograma y tabla. */
export default async function PaginaAnalisis({
  searchParams,
}: {
  searchParams: ParametrosPagina;
}) {
  const leido = leerAnalisis(await aSearchParams(searchParams));
  if (!leido.ok) {
    return <ExplorarInvalido error={leido.error} />;
  }
  const { filtros } = leido;
  const pool = obtenerPool();
  const { pestana, pagina, ventana } = filtros;
  const limite = GRUPOS_POR_PAGINA * pagina;
  const [opciones, resumen, histograma, tabla, cercanas, actualizacion] =
    await Promise.all([
      opcionesAnalisis(pool),
      resumenAnalisis(pool, filtros),
      histogramaDias(pool, filtros),
      pestana === "procesos"
        ? procesosAnalisis(pool, filtros, PROCESOS_POR_PAGINA * pagina).then(
            (r): TablaAnalisis => ({
              tipo: "procesos",
              ...r,
              limite: PROCESOS_POR_PAGINA * pagina,
            }),
          )
        : pestana === "cercanas"
          ? gruposCercanos(pool, filtros, ventana, limite).then(
              (r): TablaAnalisis => ({ tipo: "cercanas", ...r, limite }),
            )
          : agruparPor(pool, filtros, pestana, limite).then(
              (agrupados): TablaAnalisis => ({
                tipo: "grupos",
                agrupados,
                limite,
              }),
            ),
      // El conteo de la pestaña; en «Compras cercanas» ya viene en la tabla.
      pestana === "cercanas"
        ? null
        : contarGruposCercanos(pool, filtros, ventana),
      leerActualizacionSegura(),
    ]);
  return (
    <Explorar
      filtros={filtros}
      opciones={opciones}
      resumen={resumen}
      histograma={histograma}
      tabla={tabla}
      cercanas={tabla.tipo === "cercanas" ? tabla.total : (cercanas ?? 0)}
      corte={actualizacion === null ? null : formatoFecha(actualizacion)}
    />
  );
}
