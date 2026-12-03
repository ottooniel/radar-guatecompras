import { mesesCargados } from "@radar-guatecompras/core/consultas";
import { formatoFecha } from "@radar-guatecompras/core/formato";
import { contarAbiertas } from "@radar-guatecompras/core/oportunidades";
import type { Metadata } from "next";
import Link from "next/link";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import { leerAhora } from "@/lib/ahora";
import { obtenerPool } from "@/lib/db";
import { cargaAtrasada, textoActualizado, textoMeses } from "@/lib/fechas";
import "../tokens.css";
import "../v4.css";
import "./inicio.css";

const DESCRIPCION =
  "Compras abiertas del Estado de Guatemala para ofertar a tiempo, y cifras de adjudicación con su NOG. Datos abiertos de Guatecompras, actualizados cada mañana.";

export const metadata: Metadata = {
  title: { absolute: "Radar Guatecompras: las compras públicas de Guatemala" },
  description: DESCRIPCION,
  openGraph: {
    title: "Radar Guatecompras",
    description: DESCRIPCION,
    type: "website",
    locale: "es_GT",
    siteName: "Radar Guatecompras",
  },
};

/** Inicio (Inicio.dc.html): elegir entre Oportunidades y Análisis. */
export default async function PaginaInicio() {
  const ahora = leerAhora();
  const pool = obtenerPool();
  const [actualizacion, abiertas, meses] = await Promise.all([
    leerActualizacionSegura(),
    contarAbiertas(pool, ahora),
    mesesCargados(pool),
  ]);
  return (
    <MarcoV4
      actualizacion={actualizacion}
      atrasada={cargaAtrasada(actualizacion, ahora)}
    >
      <section className="hero">
        <Circuito />
        <h1>Las compras públicas de Guatemala, a tiempo y en claro</h1>
        <p>
          Datos abiertos de Guatecompras, actualizados cada mañana.{" "}
          {textoActualizado(actualizacion, ahora)} ¿Qué vienes a hacer?
        </p>
      </section>

      <div className="doors">
        <section className="door" data-mod="op" aria-labelledby="h-op">
          <p className="mk">
            <i style={{ background: "var(--jade)" }} />
            Vendo al Estado
          </p>
          <h2 id="h-op">
            Entérate cada mañana de las compras abiertas de tu rubro
          </h2>
          <p className="d">
            Escribe qué vendes y dónde entregas. Te mandamos por correo solo los
            concursos en los que todavía puedes ofertar.
          </p>
          {/* «Crear mi alerta gratis» llega con las alertas (prompt 7). */}
          <div className="row">
            <Link className="btn btn-pri" href="/oportunidades">
              Ver compras abiertas
            </Link>
          </div>
          <p className="t-sm mut3">
            {abiertas === 1
              ? "Hoy hay 1 compra abierta en todo el país."
              : `Hoy hay ${abiertas.toLocaleString("en-US")} compras abiertas en todo el país.`}
          </p>
        </section>
        <section className="door" data-mod="an" aria-labelledby="h-an">
          <p className="mk">
            <i style={{ background: "var(--anil)" }} />
            Analizo compras
          </p>
          <h2 id="h-an">Pregunta en español y obtén cifras con su NOG</h2>
          <p className="d">
            Tiempos de adjudicación, número de ofertas y rangos de montos, por
            entidad, unidad, producto o proveedor.
          </p>
          <form className="ask" action="/analisis" method="get">
            <label className="sr" htmlFor="q">
              Tu pregunta
            </label>
            <input
              className="in"
              id="q"
              name="q"
              maxLength={200}
              placeholder="Ej.: ¿cuánto tarda el IGSS en adjudicar?"
            />
            <button className="btn btn-pri" type="submit">
              Analizar
            </button>
          </form>
          <p className="t-sm mut3">{textoMeses(meses)}</p>
        </section>
      </div>

      <section className="datos" id="datos" aria-labelledby="h-datos">
        <h2 className="t-sec" id="h-datos">
          Acerca de los datos
        </h2>
        <p>
          Radar usa los datos abiertos OCDS de Guatecompras y los carga cada
          mañana
          {actualizacion === null
            ? "."
            : `; la última carga terminó el ${formatoFecha(actualizacion)}`}{" "}
          Guarda los últimos 5 meses; para fechas anteriores, descarga los
          archivos del OCDS de Guatecompras.
        </p>
        <p>
          El rubro se deduce de la descripción de cada compra; no es la
          categoría oficial. Radar no muestra nombres de funcionarios ni de la
          junta. Los indicadores describen datos publicados y no son una
          acusación.
        </p>
      </section>
    </MarcoV4>
  );
}

function Circuito() {
  return (
    <svg
      className="circ"
      viewBox="0 0 560 150"
      aria-hidden="true"
      fill="none"
      stroke="#DCE3F0"
      strokeWidth="1.5"
    >
      <path d="M560 30H380l-26 26H230l-22 22H120" />
      <path d="M560 92H420l-20-20H300l-30 30H180" />
      <path d="M470 0v18l14 14" />
      <path d="M330 150v-24l20-20h90" />
      <circle cx="120" cy="78" r="3" fill="#DCE3F0" />
      <circle cx="354" cy="56" r="3" fill="#DCE3F0" />
      <circle cx="180" cy="102" r="3" fill="#DCE3F0" />
      <circle cx="440" cy="106" r="3" fill="#DCE3F0" />
    </svg>
  );
}
