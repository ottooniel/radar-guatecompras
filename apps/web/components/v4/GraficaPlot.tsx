"use client";

import { formatoMontoRedondeado } from "@radar-guatecompras/core/formato";
import type { Markish } from "@observablehq/plot";
import { useEffect, useRef } from "react";
import {
  columnas,
  diasTexto,
  filasEtiqueta,
  MARGEN,
  marcaCercana,
  marcas,
  marcasCercanas,
  marcasRedondas,
  margenLado,
  montoCorto,
  porcentaje,
  type Spec,
} from "@/lib/graficas";

type Plot = typeof import("@observablehq/plot");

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
      svg?.setAttribute("aria-hidden", "true");
      contenedor.replaceChildren(...(svg === null ? [] : [svg]));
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
  contorno: string;
  limite: string;
  linea: string;
  jade: string;
  jadeSuave: string;
  papel: string;
  superficie: string;
  texto: string;
}

function colores(el: HTMLElement): Colores {
  const css = getComputedStyle(el);
  const v = (nombre: string) => css.getPropertyValue(nombre).trim();
  return {
    tinta: v("--ink"),
    contorno: v("--field"),
    limite: v("--limite"),
    linea: v("--line-2"),
    tinta2: v("--ink-2"),
    jade: v("--jade"),
    jadeSuave: v("--jade-soft"),
    papel: v("--papel"),
    superficie: v("--surface"),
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
): SVGSVGElement | HTMLElement | null {
  const estilo = {
    fontFamily: c.texto,
    fontSize: "13px",
    color: c.tinta2,
  };
  if (spec.tipo === "barras") {
    return barras(Plot, spec.conteo, ancho, alto, c, estilo);
  }
  const { dominio } = spec;
  const lado = margenLado(spec);
  // Sin lugar para dibujar: queda la caja reservada (y la lectura debajo).
  if (ancho <= 2 * lado + 1) {
    return null;
  }
  const dias = spec.tipo === "puntos" && spec.formato === "dias";
  const valor = (v: number) => (dias ? diasTexto(v) : quetzales(v));
  const cerca = spec.tipo === "puntos" ? spec.cerca : undefined;
  const corto = dias
    ? diasTexto
    : cerca
      ? (v: number) => marcaCercana(v, cerca.paso)
      : montoCorto;
  const dentro = ancho - 2 * lado;
  const xDe = (v: number) =>
    lado +
    ((v - dominio.desde) / (dominio.hasta - dominio.desde || 1)) * dentro;
  const eje = spec.tipo === "puntos" || spec.eje;
  const etiquetas = spec.tipo === "puntos";
  const filasArriba = etiquetas ? filasEtiqueta(dominio, cerca) : 0;
  const fuente = `13px ${c.texto}`;
  const fuenteFuerte = `600 ${fuente}`;
  const etiqueta = (
    x: number,
    texto: string,
    fila: number,
    color: string,
    lugar: { textAnchor: "middle" | "start" | "end"; dx: number },
  ) =>
    Plot.text([x], {
      x: (d: number) => d,
      text: () => texto,
      frameAnchor: "top",
      lineAnchor: "bottom",
      dy: -4 - fila * MARGEN.etiqueta,
      ...lugar,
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
        fill: c.papel,
        stroke: c.contorno,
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
          // El enjambre va centrado (dodge no usa insets): 2 px arriba
          // deja al menos 4 px sobre el eje (medidasPuntos suma ese margen).
          dy: -2,
          fill: (d: (typeof datos)[number]) => (d.reciente ? c.jade : c.papel),
          stroke: (d: (typeof datos)[number]) =>
            d.reciente ? c.jade : c.contorno,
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
        stroke: c.limite,
        strokeWidth: 2,
        strokeDasharray: "4,3",
        pointerEvents: "none",
      }),
    );
  }
  if (spec.tipo === "puntos") {
    if (mitad !== null) {
      const texto = `Mediana ${valor(mitad.mediana)}`;
      const x = xDe(mitad.mediana);
      marcas_.push(
        etiqueta(mitad.mediana, texto, 0, c.tinta, {
          textAnchor: ancla(x, anchoTexto(texto, fuenteFuerte), ancho),
          dx: 0,
        }),
      );
    }
    if (dominio.limite !== null) {
      const x = xDe(dominio.limite);
      // Angosto: «Límite Q90k» junto a la línea, a la izquierda si cabe.
      const texto =
        dentro < 480
          ? `Límite ${montoCorto(dominio.limite)}`
          : "Límite de compra directa";
      const medida = anchoTexto(texto, fuenteFuerte);
      const lugar =
        dentro >= 480
          ? { textAnchor: ancla(x, medida, ancho), dx: 0 }
          : x - 4 - medida >= 0
            ? { textAnchor: "end" as const, dx: -4 }
            : x + 4 + medida <= ancho
              ? { textAnchor: "start" as const, dx: 4 }
              : { textAnchor: ancla(x, medida, ancho), dx: 0 };
      marcas_.push(etiqueta(dominio.limite, texto, 1, c.limite, lugar));
    }
    // En su propio renglón, de borde a borde: no tocan la mediana ni el límite.
    const aviso = (texto: string, borde: "left" | "right") =>
      Plot.text([texto], {
        text: (t: string) => t,
        frameAnchor: `top-${borde}`,
        textAnchor: borde === "left" ? "start" : "end",
        lineAnchor: "bottom",
        dx: borde === "left" ? -lado : lado,
        dy: -4 - (filasArriba - 1) * MARGEN.etiqueta,
        fill: c.tinta2,
        pointerEvents: "none",
      });
    const conteo = (n: number, palabra: string) =>
      `${n.toLocaleString("en-US")} más ${palabra}${n === 1 ? "" : "s"}`;
    if (cerca && cerca.bajas > 0) {
      marcas_.push(aviso(`← ${conteo(cerca.bajas, "baja")}`, "left"));
    }
    if (cerca && cerca.altas > 0) {
      marcas_.push(aviso(`${conteo(cerca.altas, "alta")} →`, "right"));
    }
  }
  const lista = !eje
    ? []
    : sinChoques(
        spec.tipo === "puntos"
          ? // Detalle: marcas redondas (Q20k, Q40k…), al menos 3.
            // En la escala cercana, desde el inicio y según lo que mide cada una.
            (cerca
              ? marcasCercanas(
                  dominio,
                  cerca.paso,
                  dentro / (anchoTexto(corto(dominio.desde), fuente) + 16),
                )
              : marcasRedondas(dominio, dentro, dias)
            ).map((v) => ({ v, fija: false }))
          : // Inicio: el límite primero, luego las marcas redondas que quepan.
            [
              ...(dominio.limite === null
                ? []
                : [{ v: dominio.limite, fija: true }]),
              ...marcas(
                dominio,
                Math.max(2, Math.floor(dentro / 90)),
                false,
              ).map((v) => ({ v, fija: false })),
            ],
        corto,
        xDe,
        (t) => anchoTexto(t, fuente),
        ancho,
      );
  return Plot.plot({
    width: ancho,
    height: alto,
    marginLeft: lado,
    marginRight: lado,
    marginTop: 2 + filasArriba * MARGEN.etiqueta,
    marginBottom: eje ? MARGEN.ejeAbajo : 2,
    style: estilo,
    x: {
      domain: [dominio.desde, dominio.hasta],
      ticks: lista,
      tickFormat: corto,
      tickSize: 4,
      label: null,
      axis: eje ? "bottom" : null,
    },
    y: { axis: null, insetTop: 4, insetBottom: 4 },
    marks: [
      Plot.frame({
        anchor: "bottom",
        stroke: c.linea,
        // Bandeja: la fila con escala propia lleva la línea base punteada.
        strokeDasharray:
          spec.tipo === "regla" && spec.propia ? "3,3" : undefined,
      }),
      ...marcas_,
    ],
  });
}

/**
 * Marcas que caben: dentro de la caja y sin chocar (4 px entre textos). Las
 * fijas van siempre; las demás, en orden, solo si caben.
 */
function sinChoques(
  candidatas: { v: number; fija: boolean }[],
  texto: (v: number) => string,
  xDe: (v: number) => number,
  medir: (t: string) => number,
  ancho: number,
): number[] {
  const puestas: { v: number; a: number; b: number }[] = [];
  for (const { v, fija } of candidatas) {
    const x = xDe(v);
    const w = medir(texto(v)) / 2 + 2;
    const [a, b] = [x - w, x + w];
    const choca =
      a < 0 ||
      b > ancho ||
      puestas.some((p) => p.v === v || (a < p.b && b > p.a));
    if (fija || !choca) {
      puestas.push({ v, a, b });
    }
  }
  return puestas.map((p) => p.v).sort((a, b) => a - b);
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
  if (ancho <= izquierda + 2 + 1) {
    return null;
  }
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
        stroke: (d: Fila) => (d.comun ? c.jade : c.contorno),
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
