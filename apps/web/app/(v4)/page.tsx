import type { Metadata } from "next";
import Link from "next/link";
import { EJEMPLO_BUSQUEDA } from "@/components/v4/Explorar";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import { leerAhora } from "@/lib/ahora";
import { alertasAbiertas } from "@/lib/env";
import { cargaAtrasada, textoMeses } from "@/lib/fechas";
import { leerCifrasInicio } from "@/lib/inicio";
import "../tokens.css";
import "../v4.css";
import "./inicio.css";

const DESCRIPCION =
  "Compras abiertas del Estado de Guatemala para ofertar a tiempo, y cifras de adjudicación con su número de Guatecompras. Datos abiertos de Guatecompras, actualizados cada mañana.";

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
  const cifras = await leerCifrasInicio();
  const actualizacion = cifras?.actualizacion ?? null;
  const alertas = alertasAbiertas();
  return (
    <MarcoV4
      actualizacion={actualizacion}
      atrasada={cargaAtrasada(actualizacion, ahora)}
    >
      <section className="hero">
        <Circuito />
        <h1>Las compras públicas de Guatemala, a tiempo y en claro</h1>
        <p>
          Datos abiertos de Guatecompras, actualizados cada mañana. ¿Qué vienes
          a hacer?
        </p>
      </section>

      <div className="doors">
        <section className="door" data-mod="op" aria-labelledby="h-op">
          <p className="mk">
            <i style={{ background: "var(--jade)" }} />
            Vendo al Estado
          </p>
          <h2 id="h-op">
            {alertas
              ? "Entérate cada mañana de las compras abiertas de tu rubro"
              : "Encuentra las compras abiertas de tu rubro"}
          </h2>
          <p className="d">
            {alertas
              ? "Escribe qué vendes y dónde entregas, y cada mañana te mandamos las compras publicadas el día anterior."
              : "Escribe qué vendes y dónde entregas, y ve solo los concursos en los que todavía puedes ofertar."}
          </p>
          <div className="row">
            {alertas && (
              <Link className="btn btn-pri" href="/oportunidades/alerta">
                Crear mi alerta gratis
              </Link>
            )}
            <Link
              className={alertas ? "btn btn-sec" : "btn btn-pri"}
              href="/oportunidades"
            >
              Ver compras abiertas
            </Link>
          </div>
          <p className="t-sm mut3">{textoAbiertas(cifras?.abiertas)}</p>
        </section>
        <section className="door" data-mod="an" aria-labelledby="h-an">
          <p className="mk">
            <i style={{ background: "var(--anil)" }} />
            Analizo compras
          </p>
          {/* V4: vuelve «Pregunta en español». */}
          <h2 id="h-an">
            Busca por palabras y obtén cifras con su número de Guatecompras
          </h2>
          <p className="d">
            Tiempos de adjudicación, número de ofertas y rangos de montos, por
            entidad, unidad, producto o proveedor.
          </p>
          <form className="ask" action="/analisis" method="get">
            <label className="sr" htmlFor="q">
              Qué buscas
            </label>
            <input
              className="in"
              id="q"
              name="q"
              maxLength={200}
              placeholder={`Ej.: ${EJEMPLO_BUSQUEDA}`}
              enterKeyHint="search"
            />
            <button className="btn btn-pri" type="submit">
              Analizar
            </button>
          </form>
          <p className="t-sm mut3">
            {cifras === null
              ? "Datos de los últimos 5 meses cargados."
              : textoMeses(cifras.meses)}
          </p>
        </section>
      </div>

      <section className="datos" id="datos" aria-labelledby="h-datos">
        <h2 className="t-sec" id="h-datos">
          Acerca de los datos
        </h2>
        <p>
          {/* La fecha de los datos va una sola vez: al pie (MarcoV4). */}
          Radar usa los datos abiertos OCDS de Guatecompras y los carga cada
          mañana. Guarda los últimos 5 meses; para fechas anteriores, descarga
          los archivos del OCDS de Guatecompras.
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

function textoAbiertas(abiertas: number | undefined): string {
  if (abiertas === undefined) {
    return "Compras abiertas de todo el país, cada mañana.";
  }
  return abiertas === 1
    ? "Hoy hay 1 compra abierta en todo el país."
    : `Hoy hay ${abiertas.toLocaleString("en-US")} compras abiertas en todo el país.`;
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
