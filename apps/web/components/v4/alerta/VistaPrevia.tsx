"use client";

import {
  DEMASIADAS,
  erroresDe,
  esquemaFiltros,
  type Errores,
  type Formulario,
} from "@radar-guatecompras/core/alerta-borrador";
import { formatoEntero } from "@radar-guatecompras/core/formato";
import { MODALIDADES } from "@radar-guatecompras/core/modalidades";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AVISO_SIN_PRODUCTO } from "./valores";

/** Lo que responde /oportunidades/alerta/vista. */
export type RespuestaDeVista = VistaDeAlerta | { consultaVacia: true };

interface VistaDeAlerta {
  /** Publicados en los últimos 30 días, cerrados o no. */
  total: number;
  porSemana: number;
  /** Todos los que hoy siguen abiertos. */
  abiertos: number;
  /** Los primeros, en el orden de la bandeja. */
  concursos: {
    nog: string;
    titulo: string;
    quien: string;
    modalidad: string;
    cierre: string;
    /** Otros casi iguales, que la bandeja junta en la misma fila. */
    iguales: number;
    /** Las palabras o frases que no están completas en el título. */
    enProductos: string[];
  }[];
}

const O = new Intl.ListFormat("es", { type: "disjunction" });
const Y = new Intl.ListFormat("es", { type: "conjunction" });
const entreComillas = (palabras: readonly string[]) =>
  palabras.map((p) => `«${p}»`);

/** Los filtros que la vista previa necesita; `null` si todavía no alcanzan. */
function cuerpoDeVista(f: Formulario): string | null {
  if (
    f.palabras.length === 0 ||
    (!f.todoElPais && f.departamentos.length === 0) ||
    f.modalidades.length === 0
  ) {
    return null;
  }
  const { palabras, excluir, todoElPais, departamentos } = f;
  return JSON.stringify({
    palabras,
    excluir,
    todoElPais,
    departamentos,
    rubros: f.rubros,
    unidades: f.unidades,
    modalidades: f.modalidades,
  });
}

/** Por qué no valen las palabras; `null` si valen o si aún no hay. */
function motivoDe(f: Formulario): string | null {
  if (f.palabras.length === 0) {
    return null;
  }
  const leido = esquemaFiltros.safeParse(f);
  const { palabras, excluir }: Errores = leido.success
    ? {}
    : erroresDe(leido.error);
  return (
    palabras ??
    (excluir === undefined ? null : `«No te avisamos de»: ${excluir}`)
  );
}

export interface EstadoDeVista {
  /** Por qué no se puede calcular todavía. */
  falta: string | null;
  /** La última que llegó; mientras se calcula otra, sigue a la vista. */
  vista: VistaDeAlerta | null;
  estado: "calculando" | "lista" | "fallo";
  /** Repite la misma consulta, después de un fallo. */
  reintentar: () => void;
}

/** Una consulta por cambio, con pausa. */
export function useVista(formulario: Formulario): EstadoDeVista {
  const motivo = motivoDe(formulario);
  const cuerpo = motivo === null ? cuerpoDeVista(formulario) : null;
  const [dato, setDato] = useState<{
    cuerpo: string;
    vista: RespuestaDeVista | null;
  }>();
  const [intento, setIntento] = useState(0);
  const reintentar = () => {
    setDato(undefined);
    setIntento((n) => n + 1);
  };
  useEffect(() => {
    if (cuerpo === null) {
      return;
    }
    const corte = new AbortController();
    const espera = setTimeout(() => {
      fetch("/oportunidades/alerta/vista", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: cuerpo,
        signal: corte.signal,
      })
        .then((r) => (r.ok ? (r.json() as Promise<RespuestaDeVista>) : null))
        .then((vista) => setDato({ cuerpo, vista }))
        .catch(() => {
          if (!corte.signal.aborted) {
            setDato({ cuerpo, vista: null });
          }
        });
    }, 400);
    return () => {
      clearTimeout(espera);
      corte.abort();
    };
  }, [cuerpo, intento]);
  if (cuerpo === null) {
    return {
      falta:
        motivo ??
        (formulario.palabras.length === 0
          ? "Agrega una palabra de lo que vendes"
          : "Elige al menos un departamento y una modalidad"),
      vista: null,
      estado: "lista",
      reintentar,
    };
  }
  const alDia = dato?.cuerpo === cuerpo;
  const vista = dato?.vista ?? null;
  if (vista !== null && "consultaVacia" in vista) {
    return {
      falta: alDia ? AVISO_SIN_PRODUCTO : null,
      vista: null,
      estado: alDia ? "lista" : "calculando",
      reintentar,
    };
  }
  return {
    falta: null,
    vista,
    estado: !alDia ? "calculando" : vista === null ? "fallo" : "lista",
    reintentar,
  };
}

const deConcursos = (n: number) =>
  n === 1 ? "concurso abierto" : "concursos abiertos";
const coinciden = (n: number) =>
  `${deConcursos(n)} ${n === 1 ? "coincide" : "coinciden"} hoy`;
const sinMostrar = ({ abiertos, concursos }: VistaDeAlerta) =>
  concursos.reduce((quedan, c) => quedan - 1 - c.iguales, abiertos);
const enElMes = ({ total }: VistaDeAlerta) =>
  `${formatoEntero(total)} ${total === 1 ? "concurso" : "concursos"} en 30 días`;

function porSemana(n: number): string {
  const redondo = Math.round(n);
  return n < 1
    ? "menos de uno por semana"
    : redondo === 1
      ? "uno por semana"
      : `unos ${formatoEntero(redondo)} por semana`;
}

/** «Con «tóner» o «tinta» · en todo el país · compra directa y cotización». */
function criterios(f: Formulario): string {
  return [
    `Con ${O.format(entreComillas(f.palabras))}`,
    f.excluir.length > 0 && `sin ${O.format(entreComillas(f.excluir))}`,
    f.todoElPais ? "en todo el país" : `en ${O.format(f.departamentos)}`,
    f.modalidades.length === MODALIDADES.length
      ? "todas las modalidades"
      : Y.format(
          MODALIDADES.filter((m) => f.modalidades.includes(m.patron)).map((m) =>
            m.corto.toLowerCase(),
          ),
        ),
    f.rubros.length > 0 &&
      `${f.rubros.length} ${f.rubros.length === 1 ? "rubro" : "rubros"}`,
    f.unidades.length > 0 &&
      `${f.unidades.length} ${f.unidades.length === 1 ? "unidad compradora" : "unidades compradoras"}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** En angosto, bajo el paso 1: la vista previa queda al final. */
export function ResumenDeVista({ vista, estado }: EstadoDeVista) {
  return vista === null || estado === "fallo" ? null : (
    <p className="mini">
      <span>
        <b>{formatoEntero(vista.abiertos)}</b> {coinciden(vista.abiertos)}
      </span>
      <a href="#vista-previa">Ver vista previa</a>
    </p>
  );
}

export function VistaPrevia({
  formulario,
  editando,
  ...datos
}: EstadoDeVista & { formulario: Formulario; editando: boolean }) {
  const { falta, vista, estado, reintentar } = datos;
  const igual = editando ? "guardar los cambios" : "crear la alerta";
  const fallo = `No pudimos calcular la vista previa. Puedes ${igual} igual.`;
  return (
    <aside
      className="pv solo-js"
      id="vista-previa"
      aria-labelledby="vista-previa-l"
      tabIndex={-1}
    >
      {/* Aparte de lo visible: se anuncia una vez, cuando llega el resultado. */}
      <p className="sr" role="status">
        {estado === "fallo"
          ? fallo
          : falta === AVISO_SIN_PRODUCTO
            ? falta
            : vista !== null &&
              `${formatoEntero(vista.abiertos)} ${coinciden(vista.abiertos)}. Te habrían llegado ${enElMes(vista)}.`}
      </p>
      <div className="pv-h">
        <p className="t-lbl">Vista previa</p>
        <h2 id="vista-previa-l">Concursos abiertos que coinciden hoy</h2>
        {falta === null && estado !== "fallo" && vista !== null && (
          <>
            <p className="pv-n">
              <b>{formatoEntero(vista.abiertos)}</b>{" "}
              {deConcursos(vista.abiertos)}
            </p>
            <p className="t-sm mut">{criterios(formulario)}</p>
            <p className="t-sm">
              Te habrían llegado <b className="strong">{enElMes(vista)}</b>
              {vista.total > 0 && `, ${porSemana(vista.porSemana)}`}.
              {vista.total > DEMASIADAS &&
                ` Son muchos: prueba con palabras más específicas, como «cloro para piscina» en vez de «cloro», o elige departamentos. Puedes ${igual} así.`}
            </p>
          </>
        )}
      </div>
      {falta !== null ? (
        <p className="pv-vacia">
          <b>{falta}.</b> Así te mostramos los concursos que coinciden.
        </p>
      ) : estado === "fallo" ? (
        <div className="pv-vacia">
          <p>{fallo}</p>
          <button
            type="button"
            className="btn btn-sec"
            onClick={(e) => {
              // El botón se va al reintentar: el foco se queda en el panel.
              e.currentTarget.closest("aside")?.focus({ preventScroll: true });
              reintentar();
            }}
          >
            Reintentar
          </button>
        </div>
      ) : vista === null ? (
        <p className="pv-vacia">Calculando…</p>
      ) : (
        <div aria-busy={estado === "calculando" || undefined}>
          {vista.abiertos === 0 ? (
            <p className="pv-vacia">
              <b>Hoy no hay concursos abiertos con esta búsqueda.</b> Puedes{" "}
              {igual} igual: te escribimos cuando aparezca uno.
            </p>
          ) : (
            <ul>
              {vista.concursos.map((c) => (
                <li key={c.nog}>
                  {/* En otra pestaña: aquí se perdería lo escrito. */}
                  <Link
                    href={`/oportunidades/${c.nog}`}
                    prefetch={false}
                    target="_blank"
                  >
                    <span className="pv-t">{c.titulo}</span>
                    <span className="sr">, abre en otra pestaña</span>
                  </Link>
                  <p>{c.quien}</p>
                  <p className="pv-m">
                    <span className="etq">{c.modalidad}</span>
                    <span>{c.cierre}</span>
                    <span>NOG {c.nog}</span>
                  </p>
                  {c.iguales > 0 && (
                    <p>Y {formatoEntero(c.iguales)} casi iguales.</p>
                  )}
                  {c.enProductos.length > 0 && (
                    <p>
                      {/* Una frase puede estar repartida entre los dos. */}
                      {c.enProductos.some((p) => p.includes(" "))
                        ? "En el título o los productos"
                        : "En los productos"}
                      : {Y.format(entreComillas(c.enProductos))}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          {sinMostrar(vista) > 0 && (
            <p className="pv-mas">Y {formatoEntero(sinMostrar(vista))} más.</p>
          )}
        </div>
      )}
      <div className="pv-f">
        <p>
          {formulario.frecuencia === "diaria"
            ? "Normalmente te avisamos dos días después de que se publica, con el plazo habitual de esa unidad para ofertar."
            : "Cada lunes te mandamos los publicados en la semana."}
        </p>
      </div>
    </aside>
  );
}
