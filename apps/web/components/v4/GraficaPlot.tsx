"use client";

import { formatoMontoRedondeado } from "@radar-guatecompras/core/formato";
import type { Markish } from "@observablehq/plot";
import { useEffect, useRef } from "react";
import {
  columnas,
  diasTexto,
  MARGEN,
  marcas,
  montoCorto,
  porcentaje,
  type Spec,
} from "@/lib/graficas";

type Plot = typeof import("@observablehq/plot");

/** Contorno de los puntos y barras neutras: 3.9:1 sobre blanco. */
const CONTORNO = "#76819A";
/** Maíz oscuro del límite: 3.7:1 sobre blanco (el mismo de la v6.2). */
const LIMITE = "#b07a12";

/**
 * Gráfica de Observable Plot. El servidor pinta la caja con el alto
 * reservado y el nombre accesible; Plot se carga aquí, después de hidratar,
 * y no entra en el JS inicial de la página. Sin JS queda la caja vacía y la
 * lectura en palabras que va debajo.
 */
export function GraficaPlot({
  spec,
  etiqueta,
  alto,
}: {
  spec: Spec;
  /** Nombre accesible: la gráfica completa en palabras. */
  etiqueta: string;
  alto: number;
}) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const contenedor = caja.current;
    if (contenedor === null) {
      return;
    }
    let plot: Plot | null = null;
    let ancho = 0;
    let vivo = true;
    const dibujar = () => {
      if (plot === null || ancho <= 0) {
        return;
      }
      const svg = graficar(plot, spec, ancho, alto, colores(contenedor));
      svg.setAttribute("aria-hidden", "true");
      contenedor.replaceChildren(svg);
    };
    const observador = new ResizeObserver(([entrada]) => {
      const nuevo = Math.floor(entrada?.contentRect.width ?? 0);
      if (nuevo !== ancho) {
        ancho = nuevo;
        dibujar();
      }
    });
    observador.observe(contenedor);
    void import("@observablehq/plot").then((modulo) => {
      if (vivo) {
        plot = modulo;
        dibujar();
      }
    });
    return () => {
      vivo = false;
      observador.disconnect();
      contenedor.replaceChildren();
    };
  }, [spec, alto]);
  return (
    <div
      ref={caja}
      className="plot"
      role="img"
      aria-label={etiqueta}
      style={{ height: alto }}
    />
  );
}

interface Colores {
  tinta: string;
  tinta2: string;
  jade: string;
  jadeSuave: string;
  superficie: string;
  texto: string;
}

function colores(el: HTMLElement): Colores {
  const css = getComputedStyle(el);
  const v = (nombre: string, otro: string) =>
    css.getPropertyValue(nombre).trim() || otro;
  return {
    tinta: v("--ink", "#0F1A3D"),
    tinta2: v("--ink-2", "#45506B"),
    jade: v("--jade", "#0B7560"),
    jadeSuave: v("--jade-soft", "#E5F3EF"),
    superficie: v("--surface", "#F3F5F9"),
    texto: css.fontFamily,
  };
}

/** Ancho de un texto con la fuente de la página (para no cortarlo). */
function anchoTexto(texto: string, fuente: string): number {
  const ctx = document.createElement("canvas").getContext("2d");
  if (ctx === null) {
    return texto.length * 8;
  }
  ctx.font = fuente;
  return ctx.measureText(texto).width;
}

/** Ancla para que una etiqueta centrada en `x` no se salga de [0, ancho]. */
function ancla(
  x: number,
  medida: number,
  ancho: number,
): "middle" | "start" | "end" {
  if (x - medida / 2 >= 0 && x + medida / 2 <= ancho) {
    return "middle";
  }
  return x + medida <= ancho ? "start" : "end";
}

const quetzales = (v: number) =>
  formatoMontoRedondeado(String(v)) ?? montoCorto(v);

function graficar(
  Plot: Plot,
  spec: Spec,
  ancho: number,
  alto: number,
  c: Colores,
): SVGSVGElement | HTMLElement {
  const estilo = {
    fontFamily: c.texto,
    fontSize: "13px",
    color: c.tinta2,
  };
  if (spec.tipo === "barras") {
    return barras(Plot, spec.conteo, ancho, alto, c, estilo);
  }
  const { dominio } = spec;
  const dias = spec.tipo === "puntos" && spec.formato === "dias";
  const valor = (v: number) => (dias ? diasTexto(v) : quetzales(v));
  const dentro = ancho - 2 * MARGEN.lado;
  const xDe = (v: number) =>
    MARGEN.lado +
    ((v - dominio.desde) / (dominio.hasta - dominio.desde || 1)) * dentro;
  const eje = spec.tipo === "puntos" || spec.eje;
  const etiquetas = spec.tipo === "puntos";
  const filasArriba = etiquetas ? (dominio.limite === null ? 1 : 2) : 0;
  const fuenteFuerte = `600 13px ${c.texto}`;
  const etiqueta = (x: number, texto: string, fila: number, color: string) =>
    Plot.text([x], {
      x: (d: number) => d,
      text: () => texto,
      frameAnchor: "top",
      lineAnchor: "bottom",
      dy: -4 - fila * MARGEN.etiqueta,
      textAnchor: ancla(xDe(x), anchoTexto(texto, fuenteFuerte), ancho),
      fill: color,
      fontWeight: 600,
      pointerEvents: "none",
    });
  const mitad = spec.mitad;
  const marcas_: Markish[] = [];
  if (mitad !== null) {
    marcas_.push(
      Plot.rectX([mitad], {
        x1: "p25",
        x2: "p75",
        fill: c.jadeSuave,
        stroke: c.jade,
        strokeWidth: 1,
      }),
    );
  }
  const tip = { fontSize: 13, fontFamily: c.texto };
  if (spec.tipo === "puntos" && spec.histograma) {
    const cuantas = (n: number) =>
      n === 1 ? "1 compra" : `${n.toLocaleString("en-US")} compras`;
    const lista = columnas(spec.valores, dominio, dentro);
    // ponytail: una columna de 1 junto a una de 110 mide 1 px y se pierde en
    // el eje; al menos el 5 % del alto (el tooltip da la cuenta exacta).
    const piso = Math.max(...lista.map((d) => d.compras)) * 0.05;
    marcas_.push(
      Plot.rectY(lista, {
        x1: "x1",
        x2: "x2",
        y: (d: (typeof lista)[number]) => Math.max(d.compras, piso),
        insetLeft: 0.5,
        insetRight: 0.5,
        fill: "#fff",
        stroke: CONTORNO,
        strokeWidth: 1.5,
        title: (d: (typeof lista)[number]) =>
          d.minimo === d.maximo
            ? `${cuantas(d.compras)} de ${valor(d.minimo)}`
            : `${cuantas(d.compras)} de ${valor(d.minimo)} a ${valor(d.maximo)}`,
        tip,
      }),
    );
  } else if (spec.tipo === "puntos") {
    const datos = spec.valores.map((v, i) => ({
      v,
      reciente: i < spec.recientes,
    }));
    marcas_.push(
      Plot.dot(
        datos,
        Plot.dodgeY("middle", {
          x: "v",
          r: spec.radio,
          fill: (d: (typeof datos)[number]) => (d.reciente ? c.jade : "#fff"),
          stroke: (d: (typeof datos)[number]) =>
            d.reciente ? c.jade : CONTORNO,
          strokeWidth: 1.5,
          title: (d: (typeof datos)[number]) =>
            `${valor(d.v)}${d.reciente ? "\nDe las 5 más recientes" : ""}`,
          tip,
        }),
      ),
    );
  }
  // Encima de los puntos, sin tapar su tooltip.
  if (mitad !== null) {
    marcas_.push(
      Plot.ruleX([mitad.mediana], {
        stroke: c.tinta,
        strokeWidth: 3,
        pointerEvents: "none",
      }),
    );
  }
  if (dominio.limite !== null) {
    marcas_.push(
      Plot.ruleX([dominio.limite], {
        stroke: LIMITE,
        strokeWidth: 2,
        strokeDasharray: "4,3",
        pointerEvents: "none",
      }),
    );
  }
  if (spec.tipo === "puntos") {
    if (mitad !== null) {
      marcas_.push(
        etiqueta(mitad.mediana, `Mediana ${valor(mitad.mediana)}`, 0, c.tinta),
      );
    }
    if (dominio.limite !== null) {
      marcas_.push(
        etiqueta(dominio.limite, "Límite de compra directa", 1, LIMITE),
      );
    }
  }
  const lista = eje
    ? marcas(dominio, Math.max(2, Math.floor(dentro / 90)), dias)
    : [];
  return Plot.plot({
    width: ancho,
    height: alto,
    marginLeft: MARGEN.lado,
    marginRight: MARGEN.lado,
    marginTop: 2 + filasArriba * MARGEN.etiqueta,
    marginBottom: eje ? MARGEN.ejeAbajo : 2,
    style: estilo,
    x: {
      domain: [dominio.desde, dominio.hasta],
      ticks: lista,
      tickFormat: dias ? diasTexto : montoCorto,
      tickSize: 4,
      label: null,
      axis: eje ? "bottom" : null,
    },
    y: { axis: null, insetTop: 4 },
    marks: [Plot.frame({ anchor: "bottom", stroke: "#C9D0DC" }), ...marcas_],
  });
}

function barras(
  Plot: Plot,
  conteo: { ofertas: number; compras: number }[],
  ancho: number,
  alto: number,
  c: Colores,
  estilo: Record<string, string>,
) {
  const total = conteo.reduce((suma, f) => suma + f.compras, 0);
  const mas = Math.max(...conteo.map((f) => f.compras));
  const datos = conteo.map((f) => ({
    ...f,
    fila: f.ofertas === 1 ? "1 oferta" : `${f.ofertas} ofertas`,
    texto:
      conteo.length === 1
        ? `${f.compras.toLocaleString("en-US")} de ${total.toLocaleString("en-US")} compras (100 %)`
        : `${f.compras === 1 ? "1 compra" : `${f.compras.toLocaleString("en-US")} compras`} · ${porcentaje(f.compras, total)}`,
    comun: f.compras === mas,
  }));
  const fuente = `13px ${c.texto}`;
  const izquierda =
    Math.ceil(Math.max(...datos.map((d) => anchoTexto(d.fila, fuente)))) + 10;
  const derecha = Math.ceil(
    Math.max(...datos.map((d) => anchoTexto(d.texto, `600 ${fuente}`))) + 10,
  );
  const dentro = Math.max(1, ancho - izquierda - derecha - 2);
  // La barra más larga deja lugar a su etiqueta dentro del área.
  const tope = mas * ((dentro + derecha) / dentro);
  type Fila = (typeof datos)[number];
  return Plot.plot({
    width: ancho,
    height: alto,
    marginLeft: izquierda,
    marginRight: 2,
    marginTop: 2,
    marginBottom: 2,
    style: estilo,
    x: { domain: [0, tope], axis: null },
    y: {
      domain: datos.map((d) => d.fila),
      label: null,
      tickSize: 0,
      padding: 0.25,
    },
    marks: [
      Plot.barX(datos, {
        x: "compras",
        y: "fila",
        fill: (d: Fila) => (d.comun ? c.jade : c.superficie),
        stroke: (d: Fila) => (d.comun ? c.jade : CONTORNO),
        strokeWidth: 1,
        title: (d: Fila) => `${d.fila}: ${d.texto}`,
        tip: { fontSize: 13, fontFamily: c.texto },
      }),
      Plot.text(datos, {
        x: "compras",
        y: "fila",
        text: "texto",
        textAnchor: "start",
        dx: 6,
        fill: c.tinta,
        fontWeight: 600,
      }),
    ],
  });
}
