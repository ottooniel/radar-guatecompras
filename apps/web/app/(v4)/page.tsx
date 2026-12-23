import type { Metadata } from "next";
import Link from "next/link";
import { DEPARTAMENTOS } from "@radar-guatecompras/core/lugares";
import type { CompraAbierta } from "@radar-guatecompras/core/oportunidades";
import { aTitulo } from "@radar-guatecompras/core/titulo";
import { modalidadDe, quienEnDos } from "@/lib/compras";
import { MontoTipico } from "@/components/v4/FilaCompra";
import { EnlaceAlerta } from "@/components/v4/EnlaceAlerta";
import { Icono } from "@/components/v4/iconos";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import { SelectCustom } from "@/components/v4/SelectCustom";
import { leerAhora } from "@/lib/ahora";
import { alertasAbiertas } from "@/lib/env";
import {
  cargaAtrasada,
  diaLargo,
  fechaCorta,
  formatoHora,
  textoDatosAl,
} from "@/lib/fechas";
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

/**
 * Inicio (Inicio62.dc.html): una herramienta, no una portada. Abre con la
 * búsqueda; la lista de los publicados desde ayer es el contenido principal;
 * Análisis y el MCP son dos enlaces discretos.
 */
export default async function PaginaInicio() {
  const ahora = leerAhora();
  const cifras = await leerCifrasInicio();
  const actualizacion = cifras?.actualizacion ?? null;
  const ayer = new Date(ahora.getTime() - 24 * 60 * 60 * 1000);
  return (
    <MarcoV4
      modulo="op"
      actualizacion={actualizacion}
      atrasada={cargaAtrasada(actualizacion, ahora)}
    >
      <section className="bus" aria-labelledby="bus-t">
        <h1 id="bus-t">¿Qué le vendes al Estado?</h1>
        <p className="sub">
          Radar revisa cada mañana los datos abiertos de Guatecompras y te
          muestra los concursos donde todavía puedes ofertar, con lo que esa
          unidad suele pagar.
        </p>
        <form
          className="qf"
          action="/oportunidades"
          method="get"
          role="search"
          aria-label="Buscar concursos"
        >
          <div>
            <label className="fl" htmlFor="q">
              Producto o servicio
            </label>
            <input
              className="in"
              id="q"
              name="q"
              maxLength={200}
              autoComplete="off"
              enterKeyHint="search"
              placeholder="Por ejemplo: guantes"
            />
          </div>
          <div>
            <label className="fl" id="d-l" htmlFor="d">
              Dónde entregas
            </label>
            <SelectCustom
              id="d"
              name="departamento"
              labelledBy="d-l"
              defaultValue=""
              options={[
                { valor: "", nombre: "Todo el país" },
                ...DEPARTAMENTOS.map((departamento) => ({
                  valor: departamento,
                  nombre: departamento,
                })),
              ]}
            />
          </div>
          <button className="btn btn-pri" type="submit">
            <Icono nombre="search" />
            Buscar concursos
          </button>
        </form>
        <p className="ej t-sm mut">
          Prueba con{" "}
          {EJEMPLOS.map((ejemplo, i) => (
            <span className="ej-p" key={ejemplo}>
              <Link href={`/oportunidades?q=${encodeURIComponent(ejemplo)}`}>
                {ejemplo}
              </Link>
              {i === EJEMPLOS.length - 2
                ? " o"
                : i < EJEMPLOS.length - 1
                  ? ","
                  : "."}
              {i < EJEMPLOS.length - 1 ? " " : ""}
            </span>
          ))}
        </p>
        {alertasAbiertas() && (
          <p className="avisame t-sm mut">
            ¿Prefieres que te avisemos?{" "}
            <EnlaceAlerta>
              Recibe por correo las compras de lo que vendes.
            </EnlaceAlerta>
          </p>
        )}
      </section>

      <div className="cols">
        <section className="hoy" aria-labelledby="hoy-t">
          <div className="cab2">
            <h2 id="hoy-t">
              {cifras === null || cifras.hayNuevos
                ? `Compras directas y cotizaciones desde ayer, ${diaLargo(ayer)}`
                : "Compras directas y cotizaciones más recientes"}
            </h2>
            <span className="stamp">{textoDatosAl(actualizacion)}</span>
          </div>
          {cifras === null ? (
            <p className="vacio t-sm mut">
              No pudimos leer los concursos en este momento.{" "}
              <Link href="/oportunidades">Ver la bandeja</Link>
            </p>
          ) : cifras.recientes.length === 0 ? (
            <p className="vacio t-sm mut">
              No hay compras directas ni cotizaciones abiertas en los datos
              cargados.
            </p>
          ) : (
            <ul>
              {cifras.recientes.map((compra) => (
                <Reciente
                  key={compra.nog}
                  compra={compra}
                  conHora={cifras.hayNuevos}
                />
              ))}
            </ul>
          )}
          <p className="todos">
            <Link href="/oportunidades">
              {cifras === null
                ? "Ver todos los concursos abiertos"
                : `Ver los ${cifras.abiertas.toLocaleString("en-US")} concursos abiertos`}
            </Link>
          </p>
        </section>

        <aside className="lado" aria-label="Más de Radar">
          {cifras?.ejemplo != null && <Ejemplo compra={cifras.ejemplo} />}
          <div className="mas">
            <p>
              <b>¿Analizas compras públicas?</b>
              Busca adjudicaciones por entidad, proveedor o mes y descárgalas en
              CSV.{" "}
              <Link className="hit" href="/analisis">
                Ir a Análisis
              </Link>
            </p>
            <p id="mcp">
              <b>¿Usas un asistente de IA?</b>
              Radar también es un servidor MCP gratuito en npm.{" "}
              <a
                className="hit"
                href="https://www.npmjs.com/package/radar-guatecompras-mcp"
              >
                Cómo conectarlo
              </a>
            </p>
          </div>
        </aside>
      </div>
    </MarcoV4>
  );
}

const EJEMPLOS = ["cloro", "papelería", "aire acondicionado"];

function Reciente({
  compra,
  conHora,
}: {
  compra: CompraAbierta;
  conHora: boolean;
}) {
  const { arriba, abajo } = quienEnDos(compra);
  const titulo = aTitulo(compra.titulo) || "Título no publicado";
  return (
    <li>
      <div>
        <h3 className="ttl">
          <Link className="clamp" href={`/oportunidades/${compra.nog}`}>
            {compra.casiIguales > 0
              ? `${titulo} y ${compra.casiIguales - 1} casi iguales`
              : titulo}
          </Link>
        </h3>
        <p className="ent mut">{abajo ?? arriba}</p>
      </div>
      <span className="mod">{modalidadDe(compra)}</span>
      <span className="hr num">
        {compra.fechaPublicacion === null
          ? ""
          : conHora
            ? formatoHora(compra.fechaPublicacion)
            : fechaCorta(compra.fechaPublicacion)}
      </span>
    </li>
  );
}

/** «Así se ve un concurso en Radar»: uno real con 5 o más parecidas. */
function Ejemplo({ compra }: { compra: CompraAbierta }) {
  const { arriba, abajo } = quienEnDos(compra);
  return (
    <section className="panel" aria-labelledby="ej-t">
      <h2 id="ej-t">Así se ve un concurso en Radar</h2>
      <h3 className="ttl">
        <Link href={`/oportunidades/${compra.nog}`}>
          {aTitulo(compra.titulo) || "Título no publicado"}
        </Link>
      </h3>
      <p className="ent">
        {arriba}
        {abajo !== null && (
          <>
            <br />
            <span className="mut">{abajo}</span>
          </>
        )}
      </p>
      <MontoTipico parecidas={compra.parecidas} meses={0} ejemplo />
    </section>
  );
}
