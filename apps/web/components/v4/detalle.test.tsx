import type { Ficha } from "@radar-guatecompras/core/consultas";
import type {
  Cifra,
  CompraParecida,
  DetalleOportunidad,
  ResumenParecidas,
} from "@radar-guatecompras/core/oportunidades";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Detalle } from "./Detalle";
import { Parecidas } from "./Parecidas";

const VACIA = {
  n: 0,
  mediana: null,
  p25: null,
  p75: null,
  minimo: null,
  maximo: null,
  observados: [],
};

function compra(i: number): CompraParecida {
  return {
    nog: String(32000000 + i),
    titulo: `COMPRA DE CLORO ${i}`,
    adjudicada: `2026-11-${String(10 + i).padStart(2, "0")}T16:00:00Z`,
    proveedores: ["PROVEEDOR A, S.A."],
    diasEvaluacion: 10 + i,
    ofertas: 2 + i,
    montoGtq: `${5900 + i * 1000}.50`,
  };
}

/** Pocas: los valores observados de menor a mayor. */
function pocas(n: number): ResumenParecidas {
  const lista = Array.from({ length: n }, (_, i) => compra(i));
  const cifra = <T,>(valores: T[]): Cifra<T> => ({
    n,
    mediana: null,
    p25: null,
    p75: null,
    minimo: valores[0] ?? null,
    maximo: valores.at(-1) ?? null,
    observados: valores,
  });
  return {
    n,
    montos: cifra(lista.map((c) => c.montoGtq)),
    ofertas: cifra(lista.map((c) => c.ofertas ?? 0)),
    diasEvaluacion: cifra(lista.map((c) => c.diasEvaluacion ?? 0)),
    lista,
  };
}

function texto(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|\s+/g, " ")
    .trim();
}

/** Lo que solo se ve desde 620 px (`.obs`). */
function observados(html: string): string[] {
  return [...html.matchAll(/class="t-sm mut num obs">([^<]*)</g)].map(
    (m) => m[1] ?? "",
  );
}

function pintar(parecidas: ResumenParecidas | null, meses = 5) {
  return renderToStaticMarkup(
    <Parecidas parecidas={parecidas} meses={meses} analisis={null} />,
  );
}

describe("bloque de parecidas", () => {
  it("0: lo dice con palabras, sin cifras ni tabla", () => {
    const html = pintar({
      n: 0,
      montos: VACIA,
      ofertas: VACIA,
      diasEvaluacion: VACIA,
      lista: [],
    });
    expect(texto(html)).toContain(
      "Ninguna compra parecida de esta unidad adjudicada en los últimos 5 meses.",
    );
    expect(html).not.toContain("<table");
    expect(html).not.toContain("t-fig");
  });

  it("sin unidad o rubro: sin datos suficientes", () => {
    expect(texto(pintar(null))).toContain(
      "Sin datos suficientes: la compra no publica su unidad o su rubro",
    );
  });

  it("1: sin datos suficientes para una mediana, el valor observado y la tabla", () => {
    const html = pintar(pocas(1), 1);
    const t = texto(html);
    expect(t).toContain(
      "1 compra parecida de esta unidad, adjudicada en el último mes. Sin datos suficientes para una mediana: abajo, el valor observado.",
    );
    expect(t).toContain("Montos adjudicados Q5,901");
    expect(t).toContain("Ofertas recibidas 2");
    expect(t).toContain("Días en evaluación 10 días");
    expect(observados(html)).toEqual([]);
    // v4.2: monto de la tabla sin centavos.
    expect(t).toContain("Q5,901");
    expect(html).toContain(
      '<caption class="sr">Compras parecidas adjudicadas</caption>',
    );
    expect(html).not.toMatch(/<th(?=[ >])(?![^>]*scope="col")/);
    expect(t).not.toContain("mediana ·");
  });

  it("2 a 4: rango, valores observados (solo en anchos mayores) y tabla", () => {
    const html = pintar(pocas(4));
    const t = texto(html);
    expect(t).toContain(
      "4 compras parecidas de esta unidad, adjudicadas en los últimos 5 meses. Sin datos suficientes para una mediana: abajo, los valores observados.",
    );
    expect(t).toContain("Q5,901 a Q8,901");
    expect(t).toContain("2 a 5");
    expect(t).toContain("10 a 13 días");
    expect(observados(html)).toEqual([
      "Q5,901, Q6,901, Q7,901 y Q8,901",
      "2, 3, 4 y 5",
      "10, 11, 12 y 13, del cierre a la adjudicación",
    ]);
    expect(html.match(/<tr>/g)).toHaveLength(5);
    expect(t).toContain("Q8,901");
  });

  it("5 o más: mediana y «la mitad, entre X y Y» con n", () => {
    const lista = Array.from({ length: 10 }, (_, i) => compra(i));
    const html = pintar({
      n: 31,
      montos: {
        n: 31,
        mediana: "12750.40",
        p25: "7320.00",
        p75: "18400.60",
        minimo: "5900.00",
        maximo: "30000.00",
        observados: [],
      },
      ofertas: {
        n: 30,
        mediana: 6,
        p25: 3,
        p75: 9,
        minimo: 1,
        maximo: 12,
        observados: [],
      },
      diasEvaluacion: {
        n: 31,
        mediana: 19,
        p25: 12,
        p75: 41,
        minimo: 3,
        maximo: 60,
        observados: [],
      },
      lista,
    });
    const t = texto(html);
    expect(t).toContain(
      "31 compras parecidas de esta unidad, adjudicadas en los últimos 5 meses. Abajo, las 10 más recientes.",
    );
    expect(t).not.toContain("Sin datos suficientes");
    expect(t).toContain(
      "Montos adjudicados Q12,750 mediana · la mitad, entre Q7,320 y Q18,401 · 31 compras",
    );
    expect(t).toContain(
      "Ofertas recibidas 6 mediana · la mitad, entre 3 y 9 · 30 compras",
    );
    expect(t).toContain(
      "Días en evaluación 19 días mediana · la mitad, entre 12 y 41 · 31 compras",
    );
    expect(observados(html)).toEqual([]);
  });

  it("5 o más iguales: «todas por X», no «entre X y X»", () => {
    const igual = <T,>(v: T, n = 6) => ({
      n,
      mediana: v,
      p25: v,
      p75: v,
      minimo: v,
      maximo: v,
      observados: [],
    });
    const t = texto(
      pintar({
        n: 6,
        montos: igual("88972.80"),
        ofertas: igual(1),
        diasEvaluacion: igual(2),
        lista: [compra(0)],
      }),
    );
    expect(t).toContain("Q88,973 mediana · todas por Q88,973 · 6 compras");
    expect(t).toContain("1 mediana · todas con 1 oferta · 6 compras");
    expect(t).toContain("2 días mediana · todas en 2 días · 6 compras");
    expect(t).not.toContain("entre Q88,973 y Q88,973");
  });

  it("5 o más con la mitad central igual pero no todas: «la mitad, en X»", () => {
    const t = texto(
      pintar({
        n: 8,
        montos: VACIA,
        ofertas: VACIA,
        diasEvaluacion: {
          n: 8,
          mediana: 4,
          p25: 4,
          p75: 4,
          minimo: 2,
          maximo: 9,
          observados: [],
        },
        lista: [compra(0)],
      }),
    );
    expect(t).toContain("4 días mediana · la mitad, en 4 días · 8 compras");
  });

  it("0 ofertas (sin dato) en la tabla dice «Sin dato»", () => {
    const resumen = pocas(1);
    resumen.lista = [{ ...compra(0), ofertas: null }];
    resumen.ofertas = VACIA;
    const html = pintar(resumen);
    expect(html).toContain('data-l="Ofertas">Sin dato<');
    expect(texto(html)).toContain("Ofertas recibidas No publicado");
  });

  it("una cifra que nadie publicó lo dice con palabras", () => {
    const resumen = pocas(2);
    resumen.ofertas = VACIA;
    expect(texto(pintar(resumen))).toContain("Ofertas recibidas No publicado");
  });
});

const FICHA: Ficha = {
  nog: "25454005",
  ocid: "ocds-xqjsxa-25454005",
  titulo: "COMPRA DE CLORO",
  estado: "Vigente",
  modalidad: "Cotización (Art. 38 LCE)",
  categoria: "goods",
  fechaPublicacion: "2026-11-19T22:25:03.000Z",
  cierre: { tipo: "vigente" },
  fechaAdjudicacion: null,
  diasAbierta: null,
  diasEvaluacion: null,
  nOfertas: null,
  ofertaMinGtq: null,
  ofertaMaxGtq: null,
  tipoNumero: "NOG",
  categoriaAprox: "Salud e insumos hospitalarios",
  comprador: {
    nit: "1",
    nombre: "INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL -IGSS-",
    unidadGcuc: "52-154",
    unidadNombre: "HOSPITAL GENERAL DE ENFERMEDADES",
    departamento: "GUATEMALA",
  },
  oferentes: null,
  mesFuente: "2026-11",
  items: [
    {
      id: "1",
      descripcion: "Cloro, galón",
      unspsc: "1",
      cantidad: "300.0000",
      unidad: "Galón",
    },
  ],
  adjudicaciones: [],
  proporcion: null,
  indicadores: [] as unknown as Ficha["indicadores"],
};

function detalle(cambios: Partial<DetalleOportunidad> = {}) {
  return renderToStaticMarkup(
    <Detalle
      detalle={{
        ficha: FICHA,
        abierta: true,
        vigenteVieja: false,
        plazo: { n: 31, mediana: 6, p25: 5, p75: 8, minimo: 2, maximo: 12 },
        meses: 5,
        parecidas: pocas(2),
        ...cambios,
      }}
      volver={{
        href: "/oportunidades?q=cloro&vista=todas",
        texto: "Volver a tu búsqueda",
      }}
      urlPagina="https://radar.example/oportunidades/25454005"
    />,
  );
}

describe("detalle", () => {
  it("las tablas tienen caption para lectores y th con scope", () => {
    const html = detalle();
    expect(html).toContain(
      '<caption class="sr">Productos de esta compra</caption>',
    );
    expect(html).toContain(
      '<caption class="sr">Compras parecidas adjudicadas</caption>',
    );
    expect(html).not.toMatch(/<th(?=[ >])(?![^>]*scope="col")/);
  });

  it("abierta: ofertar, cierre por consultar, plazo y WhatsApp", () => {
    const html = detalle();
    const t = texto(html);
    expect(t).toContain("Vigente, puedes ofertar");
    expect(html).toContain(
      'href="https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=25454005"',
    );
    expect(t).toContain("Ofertar en Guatecompras");
    expect(t).toContain(
      "Consúltalo en Guatecompras Los datos abiertos no lo traen mientras está vigente.",
    );
    expect(t).toContain("6 días Por lo general, entre 5 y 8.");
    const wa = /href="(https:\/\/wa\.me\/\?text=[^"]+)"/.exec(html)?.[1] ?? "";
    const mensaje = new URL(wa.replaceAll("&amp;", "&")).searchParams.get(
      "text",
    );
    expect(mensaje).toBe(
      "Compra abierta en Guatecompras, NOG 25454005: Compra de cloro. https://radar.example/oportunidades/25454005",
    );
    expect(html).toContain('href="/oportunidades?q=cloro&amp;vista=todas"');
    expect(html).toContain('href="/analisis?unidad=52-154&amp;rubro=Salud');
    expect(t).toContain("Radar no muestra nombres de funcionarios.");
    expect(t).not.toContain("Por qué te llegó");
  });

  it("no abierta: su estado real, sin ofertar ni «puedes ofertar»", () => {
    const html = detalle({
      abierta: false,
      ficha: { ...FICHA, estado: "Adjudicado", cierre: { tipo: "no_aplica" } },
    });
    const t = texto(html);
    expect(t).toContain("Adjudicada · ya no recibe ofertas");
    expect(t).not.toContain("puedes ofertar");
    expect(t).not.toContain("Ofertar en Guatecompras");
    expect(t).toContain("Esta modalidad no tiene plazo de ofertas");
    expect(t).not.toContain("Publicada hace más de 60 días");
  });

  it.each([
    ["Cancelado", "Cancelada · ya no recibe ofertas"],
    ["Finalizado", "Finalizada · ya no recibe ofertas"],
    ["Suspendido", "Suspendida · ya no recibe ofertas"],
  ])("estado %s en femenino y con el mismo formato", (estado, esperado) => {
    const html = detalle({
      abierta: false,
      ficha: { ...FICHA, estado, cierre: { tipo: "no_aplica" } },
    });
    expect(texto(html)).toContain(esperado);
  });

  it("publicada y cierre con el mismo formato de fecha y hora", () => {
    const t = texto(
      detalle({
        abierta: false,
        ficha: {
          ...FICHA,
          estado: "Evaluación",
          cierre: {
            tipo: "deducido",
            fecha: "2026-11-23T14:00:00.000Z",
            regla: "x",
          },
        },
      }),
    );
    expect(t).toContain("Publicada 19 nov 2026, 4:25 p. m.");
    expect(t).toContain("Cierre de ofertas 23 nov 2026, 8:00 a. m.");
  });

  it("plazo: «Todas en X días» o «Por lo general, X días»", () => {
    const plazo = { n: 6, mediana: 4, p25: 4, p75: 4, minimo: 4, maximo: 4 };
    expect(texto(detalle({ plazo }))).toContain("4 días Todas en 4 días.");
    expect(texto(detalle({ plazo: { ...plazo, minimo: 2 } }))).toContain(
      "Por lo general, 4 días.",
    );
  });

  it("v4.2: título colapsable y «Quién compra» sin repetir el NOG", () => {
    const html = detalle({ abierta: true, ficha: FICHA });
    expect(html).toMatch(
      /<h1 id="[^"]+" class="t-page ttl" data-full="false">/,
    );
    const quien = html.slice(html.indexOf('id="h-quien"'));
    expect(quien.slice(0, quien.indexOf("</dl>"))).not.toContain("NOG");
    expect(texto(html)).toContain("Especificaciones y bases: en Guatecompras.");
  });

  it("NPG: se rotula NPG y no enlaza a Guatecompras con ?nog=", () => {
    const html = detalle({
      abierta: false,
      ficha: { ...FICHA, tipoNumero: "NPG" },
    });
    const t = texto(html);
    expect(t).toContain("NPG 25454005");
    expect(t).not.toContain("NOG");
    expect(html).not.toContain("consultaConcurso.aspx");
    expect(t).toContain("Consúltalo en Guatecompras");
    const wa = /href="(https:\/\/wa\.me\/\?text=[^"]+)"/.exec(html)?.[1] ?? "";
    expect(
      new URL(wa.replaceAll("&amp;", "&")).searchParams.get("text"),
    ).toContain("Compra en Guatecompras, NPG 25454005");
  });

  it("vigente de hace más de 60 días: la nota y sin ofertar", () => {
    const t = texto(detalle({ abierta: false, vigenteVieja: true }));
    expect(t).toContain(
      "Publicada hace más de 60 días: confirma en Guatecompras si todavía recibe ofertas",
    );
    expect(t).not.toContain("Ofertar en Guatecompras");
    expect(t).not.toContain("puedes ofertar");
    expect(t).not.toContain("ya no recibe ofertas");
  });
});
