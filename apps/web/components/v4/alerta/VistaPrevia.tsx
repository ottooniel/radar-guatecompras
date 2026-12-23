"use client";

import {
  DEMASIADAS,
  erroresDe,
  esquemaFiltros,
  PROMESAS,
  type Errores,
  type Formulario,
} from "@radar-guatecompras/core/alerta-borrador";
import type { VistaPrevia } from "@radar-guatecompras/core/alertas";
import { formatoEntero } from "@radar-guatecompras/core/formato";
import { aDepartamento, aTitulo } from "@radar-guatecompras/core/titulo";
import { useEffect, useState } from "react";

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });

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

/** Una consulta por cambio, con pausa. */
function useVista(cuerpo: string | null) {
  const [dato, setDato] = useState<{
    cuerpo: string;
    vista: VistaPrevia | null;
  }>();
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
        .then((r) => (r.ok ? (r.json() as Promise<VistaPrevia>) : null))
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
  }, [cuerpo]);
  return dato;
}

export function Vista({ formulario }: { formulario: Formulario }) {
  const [abierta, setAbierta] = useState(false);
  const motivo = motivoDe(formulario);
  const cuerpo = motivo === null ? cuerpoDeVista(formulario) : null;
  const dato = useVista(cuerpo);
  const donde = formulario.todoElPais
    ? "todo el país"
    : LISTA.format(formulario.departamentos);

  let contenido;
  if (cuerpo === null || !dato?.vista) {
    contenido = (
      <>
        <p className="t-lbl">Vista previa</p>
        <p className="t-sm mut">
          {formulario.palabras.length === 0
            ? "Agrega una palabra de lo que vendes para ver cuántas compras te habrían llegado."
            : motivo !== null
              ? `${motivo}.`
              : cuerpo === null
                ? "Elige al menos un departamento y una modalidad para ver cuántas compras te habrían llegado."
                : dato?.cuerpo === cuerpo
                  ? "No pudimos calcular la vista previa. Puedes crear la alerta igual."
                  : "Calculando…"}
        </p>
      </>
    );
  } else {
    const { total, porSemana, ejemplos, rubro } = dato.vista;
    const compras = total === 1 ? "compra" : "compras";
    const semana = Math.round(porSemana);
    contenido = (
      <>
        <p className="pv-s">
          <span>
            Te habrían llegado <b className="num">{total}</b> {compras} en 30
            días
          </span>
          <button
            type="button"
            className="lnk"
            aria-expanded={abierta}
            aria-controls="pv-full"
            onClick={() => setAbierta(!abierta)}
          >
            {abierta ? "Ocultar ejemplos" : "Ver ejemplos"}
          </button>
        </p>
        <div className="pv-full" id="pv-full">
          <p className="t-lbl">Vista previa, con {donde}</p>
          <p className="pv-n">
            En los últimos 30 días te habrían llegado{" "}
            <span className="num">{total}</span> {compras}
          </p>
          {total > 0 && (
            <p className="t-sm mut">
              {porSemana < 1
                ? "Menos de una por semana."
                : semana === 1
                  ? "Una por semana."
                  : `Unas ${semana} por semana.`}{" "}
              {rubro && `Rubro más frecuente (aproximado): ${rubro}. `}
              Ejemplos, primero los que traen tu palabra en el título:
            </p>
          )}
          <ul>
            {ejemplos.map((e) => (
              <li key={e.nog}>
                <b>{aTitulo(e.titulo) || "Título no publicado"}</b>
                <span className="mut">
                  {[
                    aTitulo(e.entidad),
                    e.departamento && aDepartamento(e.departamento),
                    aTitulo(e.modalidad?.replace(/\s*\(.*$/su, "")),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
          {total <= DEMASIADAS && (
            <p className="t-sm mut3">
              ¿Muchas? Usa palabras más específicas. ¿Pocas? Agrega productos o
              departamentos.
            </p>
          )}
        </div>
        {total > DEMASIADAS && (
          <p className="warn">
            Son muchas: {formatoEntero(total)} compras en 30 días. Prueba con
            palabras más específicas, como «cloro para piscina» en vez de
            «cloro», o elige departamentos o rubro. Puedes guardarla así.
          </p>
        )}
      </>
    );
  }
  return (
    <aside
      className={abierta ? "pv open" : "pv"}
      aria-label="Vista previa"
      aria-live="polite"
    >
      <p className="t-sm strong">
        {formulario.frecuencia === "diaria"
          ? "Normalmente te avisamos dos días después de que se publica, con el plazo habitual de esa unidad para ofertar."
          : PROMESAS.semanal}
      </p>
      {contenido}
    </aside>
  );
}
