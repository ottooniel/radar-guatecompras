import {
  agruparPor,
  entidadEnPalabras,
  palabrasConResultados,
  palabrasDe,
  GRUPOS_POR_PAGINA,
  histogramaDias,
  leerAnalisis,
  opcionesAnalisis,
  procesosAnalisis,
  PROCESOS_POR_PAGINA,
  resumenAnalisis,
  totalCsv,
  type FiltrosAnalisis,
  type OpcionesAnalisis,
  type ResumenAnalisis,
} from "@radar-guatecompras/core/analisis";
import {
  contarGruposCercanos,
  gruposCercanos,
} from "@radar-guatecompras/core/compras-cercanas";
import { formatoFecha } from "@radar-guatecompras/core/formato";
import { aTitulo } from "@radar-guatecompras/core/titulo";
import type { Pool } from "pg";
import type { Metadata } from "next";
import {
  Explorar,
  ExplorarInvalido,
  type AyudaSinResultados,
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
  const [opciones, resumen, histograma, tabla, cercanas, actualizacion, csv] =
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
      totalCsv(pool, filtros),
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
      csv={csv}
      ayuda={await ayudaSinResultados(pool, filtros, opciones, resumen)}
    />
  );
}

/**
 * Búsqueda de varias palabras sin procesos: hasta 2 palabras que sí dan
 * procesos solas y, si una nombra una entidad, filtrar por ella.
 */
async function ayudaSinResultados(
  pool: Pool,
  filtros: FiltrosAnalisis,
  opciones: OpcionesAnalisis,
  resumen: ResumenAnalisis,
): Promise<AyudaSinResultados | null> {
  const palabras = palabrasDe(filtros.q ?? "");
  if (resumen.n > 0 || resumen.consultaVacia || palabras.length < 2) {
    return null;
  }
  const entidad =
    filtros.entidad === null
      ? entidadEnPalabras(palabras, opciones.entidades)
      : null;
  return {
    palabras: (await palabrasConResultados(pool, filtros))
      .slice(0, 2)
      .map((p) => p.palabra),
    entidad:
      entidad === null
        ? null
        : {
            valor: entidad.valor,
            texto: entidad.sigla ?? aTitulo(entidad.nombre),
          },
  };
}
