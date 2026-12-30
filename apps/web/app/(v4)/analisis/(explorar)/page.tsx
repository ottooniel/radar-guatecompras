import { Suspense } from "react";
import { EsqueletoExplorar } from "@/components/v4/esqueletos/Explorar";
import {
  agruparPor,
  entidadEnPalabras,
  palabrasConResultados,
  palabrasDe,
  histogramaDias,
  leerAnalisis,
  opcionesAnalisis,
  procesosAnalisis,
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
  filtrosDelCsv,
  type AyudaSinResultados,
  type TablaAnalisis,
} from "@/components/v4/Explorar";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import { obtenerPool } from "@/lib/db";
import { leerTamanoUi } from "@/lib/pagina-ui";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import "./explorar.css";
import { Tablero } from "@/components/v4/Tablero";
import "./tablero.css";

export const metadata: Metadata = {
  title: "Análisis",
  robots: { index: false },
  alternates: { canonical: "/analisis" },
};

/** Explorar (A1-Explorar.dc.html): filtros, cifras, histograma y tabla. */
export default async function PaginaAnalisis({
  searchParams,
}: {
  searchParams: ParametrosPagina;
}) {
  const search = await aSearchParams(searchParams);
  const claves = [...search.keys()].filter(
    (clave) =>
      clave !== "fbclid" && clave !== "gclid" && !clave.startsWith("utm_"),
  );
  if (!claves.length || (claves.length === 1 && claves[0] === "tablero")) {
    return <Tablero modalidad={search.get("tablero") || null} />;
  }
  return (
    <Suspense fallback={<EsqueletoExplorar />}>
      <Resultados search={search} />
    </Suspense>
  );
}
async function Resultados({ search }: { search: URLSearchParams }) {
  const leido = leerAnalisis(search);
  if (!leido.ok) {
    return <ExplorarInvalido error={leido.error} />;
  }
  const { filtros } = leido;
  const por = leerTamanoUi(search.get("por"));
  const pool = obtenerPool();
  const { pestana, pagina, ventana } = filtros;
  const limite = por * pagina;
  const desde = (pagina - 1) * por;
  const [opciones, resumen, histograma, tabla, cercanas, actualizacion, csv] =
    await Promise.all([
      opcionesAnalisis(pool),
      resumenAnalisis(pool, filtros),
      histogramaDias(pool, filtros),
      pestana === "procesos"
        ? procesosAnalisis(pool, filtros, limite).then((r): TablaAnalisis => ({
            tipo: "procesos",
            total: r.total,
            filas: r.filas.slice(desde, desde + por),
            limite: por,
          }))
        : pestana === "cercanas"
          ? gruposCercanos(pool, filtros, ventana, limite).then(
              (r): TablaAnalisis => ({
                tipo: "cercanas",
                total: r.total,
                compras: r.compras,
                grupos: r.grupos.slice(desde, desde + por),
                limite: por,
              }),
            )
          : agruparPor(pool, filtros, pestana, limite).then(
              (agrupados): TablaAnalisis => ({
                tipo: "grupos",
                agrupados: {
                  ...agrupados,
                  grupos: agrupados.grupos.slice(desde, desde + por),
                },
                limite: por,
              }),
            ),
      // El conteo de la pestaña; en «Compras cercanas» ya viene en la tabla.
      pestana === "cercanas"
        ? null
        : contarGruposCercanos(pool, filtros, ventana),
      leerActualizacionSegura(),
      totalCsv(pool, filtrosDelCsv(filtros)),
    ]);
  const enVentana = tabla.tipo === "cercanas" ? tabla.total : (cercanas ?? 0);
  return (
    <Explorar
      filtros={filtros}
      opciones={opciones}
      resumen={resumen}
      histograma={histograma}
      tabla={tabla}
      cercanas={enVentana}
      cercanasOtraVentana={
        // Solo si la página se quedaría sin tablas: ahí decide si hay salida.
        resumen.n > 0 || resumen.consultaVacia || enVentana > 0
          ? 0
          : await contarGruposCercanos(pool, filtros, ventana === 0 ? 7 : 0)
      }
      corte={actualizacion === null ? null : formatoFecha(actualizacion)}
      csv={csv}
      ayuda={
        csv > 0
          ? null
          : await ayudaSinResultados(pool, filtros, opciones, resumen)
      }
      por={por}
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
