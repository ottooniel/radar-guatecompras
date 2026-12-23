import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { formatoEntero } from "@radar-guatecompras/core/formato";
import { DEPARTAMENTOS } from "@radar-guatecompras/core/lugares";
import { EnlaceAlerta } from "@/components/v4/EnlaceAlerta";
import { Icono } from "@/components/v4/iconos";
import { BandaCifras } from "@/components/v4/inicio/Cifras";
import { Espera, TarjetaEjemplo } from "@/components/v4/inicio/Ejemplo";
import { Formas } from "@/components/v4/inicio/Formas";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import { SelectCustom } from "@/components/v4/SelectCustom";
import { leerAhora } from "@/lib/ahora";
import { alertasAbiertas } from "@/lib/env";
import { cargaAtrasada } from "@/lib/fechas";
import { leerCifrasInicio, leerCifrasDelDia } from "@/lib/inicio";
import "../tokens.css";
import "../v4.css";
import "./inicio.css";

const DESCRIPCION =
  "Encuentra concursos abiertos del Estado de Guatemala, con el monto de compras parecidas, cuántas ofertas suelen llegar y en cuántos días se decide. Datos abiertos de Guatecompras, cargados cada mañana.";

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

const SUGERENCIAS = ["cloro", "papelería", "aire acondicionado"];

/**
 * Inicio v7. El buscador no espera a nada más que al conteo de abiertos; lo
 * que sale de las cifras del día (la tarjeta, la banda y los ejemplos de las
 * pestañas) llega después, cada parte con su lugar reservado.
 */
export default async function PaginaInicio() {
  const ahora = leerAhora();
  const lectura = await leerCifrasInicio();
  const actualizacion = lectura?.actualizacion ?? null;
  // Sin await: nunca rechaza (null si falla).
  const cifras = leerCifrasDelDia(actualizacion);
  const alertas = alertasAbiertas();
  return (
    <MarcoV4
      anchoCompleto
      modulo="op"
      actualizacion={actualizacion}
      atrasada={cargaAtrasada(actualizacion, ahora)}
    >
      <div className="inicio">
        {/* Sin JavaScript lo que llega después no reemplaza su lugar. */}
        <noscript>
          <style>{".in-espera{display:none!important}"}</style>
        </noscript>
        <div className="in-sec in-hero">
          <section className="in-bus" aria-labelledby="h-inicio">
            {lectura !== null && (
              <p className="in-hoy">
                {formatoEntero(lectura.abiertas)} concursos abiertos hoy
              </p>
            )}
            <h1 id="h-inicio">
              Encuentra dónde venderle al Estado y cuánto se adjudica.
            </h1>
            <p className="in-baj">
              Radar revisa cada mañana los datos abiertos de Guatecompras y te
              muestra los concursos abiertos, con{" "}
              <b>el monto de compras parecidas</b>,{" "}
              <b>cuántas ofertas suelen llegar</b> y{" "}
              <b>en cuántos días se decide</b>.
            </p>
            <form
              className="in-form"
              action="/oportunidades"
              method="get"
              role="search"
              aria-label="Buscar concursos"
            >
              <div className="in-campo">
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
              <div className="in-campo">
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
            <div className="in-sug">
              <span id="h-sug">Prueba con</span>
              <ul aria-labelledby="h-sug">
                {SUGERENCIAS.map((texto) => (
                  <li key={texto}>
                    <Link
                      href={`/oportunidades?q=${encodeURIComponent(texto)}`}
                    >
                      {texto}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            {alertas && (
              <p className="in-avisame">
                ¿Prefieres que te avisemos?{" "}
                <EnlaceAlerta>
                  Recibe por correo las compras de lo que vendes.
                </EnlaceAlerta>
              </p>
            )}
          </section>
          <Suspense fallback={<Espera clase="in-ej" />}>
            <TarjetaEjemplo cifras={cifras} ahora={ahora} />
          </Suspense>
        </div>

        {lectura !== null && (
          <Suspense fallback={<Espera clase="banda in-cifras" />}>
            <BandaCifras cifras={cifras} abiertas={lectura.abiertas} />
          </Suspense>
        )}

        <Formas cifras={cifras} alertas={alertas} />

        <section className="in-sec in-cierre" aria-labelledby="h-cierre">
          <div>
            <h2 id="h-cierre">Empieza por lo que vendes.</h2>
            <p className="in-baj">
              Busca tu producto y mira qué suele pasar antes de ofertar.
            </p>
          </div>
          <Link className="btn btn-pri" href="/oportunidades">
            {lectura === null
              ? "Ver los concursos abiertos"
              : `Ver los ${formatoEntero(lectura.abiertas)} concursos abiertos`}
          </Link>
        </section>
      </div>
    </MarcoV4>
  );
}
