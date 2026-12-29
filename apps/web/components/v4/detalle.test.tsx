import type { Ficha } from "@radar-guatecompras/core/consultas";
import type {
  Cifra,
  CompraParecida,
  DetalleOportunidad,
  ResumenParecidas,
} from "@radar-guatecompras/core/oportunidades";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Detalle, notaDepartamento } from "./Detalle";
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

/** Los valores de las gráficas, en el orden de la lista. */
function valores(lista: CompraParecida[]): ResumenParecidas["valores"] {
  return {
    monto: lista.map((c) => Number(c.montoGtq)),
    ofertas: lista.map((c) => c.ofertas),
    dias: lista.map((c) => c.diasEvaluacion),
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
    base: "unidad_rubro",
    n,
    montos: cifra(lista.map((c) => c.montoGtq)),
    ofertas: cifra(lista.map((c) => c.ofertas ?? 0)),
    diasEvaluacion: cifra(lista.map((c) => c.diasEvaluacion ?? 0)),
    lista,
    valores: valores(lista),
    conteoOfertas: lista.map((c) => ({ ofertas: c.ofertas ?? 0, compras: 1 })),
    medidas: [],
  };
}

function texto(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|\s+/g, " ")
    .trim();
}

function pintar(parecidas: ResumenParecidas | null, meses = 5) {
  return renderToStaticMarkup(
    <Parecidas parecidas={parecidas} meses={meses} analisis={null} />,
  );
}

function muchas(): ResumenParecidas {
  return {
    base: "unidad_rubro",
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
    lista: Array.from({ length: 10 }, (_, i) => compra(i)),
    valores: valores(Array.from({ length: 31 }, (_, i) => compra(i % 10))),
    conteoOfertas: [
      { ofertas: 1, compras: 3 },
      { ofertas: 3, compras: 5 },
      { ofertas: 6, compras: 12 },
      { ofertas: 9, compras: 7 },
      { ofertas: 12, compras: 3 },
    ],
    medidas: [],
  };
}

describe("bloque de parecidas (v6.2)", () => {
  it("0: lo dice con palabras, sin cifras ni tabla", () => {
    const html = pintar({
      base: "unidad_rubro",
      n: 0,
      montos: VACIA,
      ofertas: VACIA,
      diasEvaluacion: VACIA,
      lista: [],
      valores: { monto: [], ofertas: [], dias: [] },
      conteoOfertas: [],
      medidas: [],
    });
    expect(texto(html)).toContain(
      "No hay suficientes compras adjudicadas con la misma descripción para comparar. Ninguna compra de esta unidad y del mismo rubro adjudicada en los últimos 5 meses.",
    );
    expect(html).not.toContain("<table");
    expect(html).not.toContain('class="cifra');
  });

  it("sin unidad o rubro: lo dice con palabras", () => {
    expect(texto(pintar(null))).toContain(
      "Sin compras para comparar: el concurso no publica su unidad o su rubro.",
    );
  });

  it("el aviso va como línea de texto, después de las cifras", () => {
    const html = pintar(pocas(2));
    const t = texto(html);
    expect(html).toContain('<p class="aviso');
    expect(t).toContain(
      "No hay suficientes compras adjudicadas con la misma descripción para comparar. Compras de esta unidad y del mismo rubro, adjudicadas en los últimos 5 meses. Describen lo que pasó, no califican a nadie. Adjudicado no es pagado.",
    );
    expect(t.indexOf("Describen")).toBeGreaterThan(t.indexOf("Monto"));
  });

  it("1: pocas compras para estimar, el valor observado y la tabla", () => {
    const html = pintar(pocas(1), 1);
    const t = texto(html);
    expect(t).toContain("Según 1 compra de esta unidad y del mismo rubro");
    expect(t).toContain("adjudicadas en el último mes");
    expect(t).toContain(
      "Monto adjudicado Sin datos suficientes 1 compra con el dato: Q5,901.",
    );
    expect(t).toContain("1 compra con el dato: 2 ofertas.");
    expect(t).toContain("1 compra con el dato: 10 días.");
    expect(t).toContain("La más reciente");
    expect(html).not.toContain('role="img"');
    expect(html).toContain(
      '<caption class="sr">Compras parecidas adjudicadas</caption>',
    );
    expect(html).not.toMatch(/<th(?=[ >])(?![^>]*scope="col")/);
    expect(html).toContain('href="/analisis/proceso/32000000"');
  });

  it("2 a 4: los valores observados y la tabla con todas", () => {
    const html = pintar(pocas(4));
    const t = texto(html);
    expect(t).toContain(
      "4 compras con el dato: Q5,901, Q6,901, Q7,901 y Q8,901.",
    );
    expect(t).toContain("4 compras con el dato: 2, 3, 4 y 5 ofertas.");
    expect(t).toContain("4 compras con el dato: 10, 11, 12 y 13 días.");
    expect(t).toContain("Las 4 más recientes");
    expect(html.match(/<tr>/g)).toHaveLength(5);
  });

  it("por producto: base, cantidades, entidad y nota de montos totales", () => {
    const base = muchas();
    const html = renderToStaticMarkup(
      <Parecidas
        parecidas={{
          ...base,
          base: "producto",
          lista: base.lista.map((c) => ({
            ...c,
            entidad: "MUNICIPALIDAD DE MIXCO",
            cantidad: "1200.0000",
            unidadMedida: "Unidad - 1 Unidad",
          })),
          medidas: [{ medida: "Unidad - 1 Unidad", compras: 31 }],
        }}
        meses={5}
        analisis="/analisis?q=cloro"
        producto={{ cantidad: "50.0000", unidad: "Galón" }}
      />,
    );
    const t = texto(html);
    expect(t).toContain(
      "Según 31 compras con esta misma descripción en todo el país",
    );
    expect(t).toContain(
      "Son montos totales de cada compra, no precios por unidad. Cambian con la cantidad. Esta compra: 50 (Galón). 31 de las 31 compras usan otra unidad de medida: compara el alcance en cada una.",
    );
    expect(t).toContain(
      "Compras de un solo producto y de la misma modalidad, adjudicadas en los últimos 5 meses. La dosis, el modelo o el tamaño pueden ser otros: revisa el título de cada una. Describen lo que pasó, no califican a nadie. Adjudicado no es pagado.",
    );
    expect(t).not.toContain("mismo producto");
    expect(t).toContain("Municipalidad de Mixco NOG 32000000");
    expect(html.match(/1,200 \(Unidad - 1 Unidad\)/g)).toHaveLength(5);
    expect(t).toContain("Buscar este producto en Análisis");
    expect(t).not.toContain("Ver las 31");
    expect(t).not.toContain("No hay suficientes compras");
  });

  it.each([
    ["escrita de otro modo", "Galón (US)", [[" GALON(US) ", 31]], null],
    ["«- 1 Unidad» es la misma", "Unidad", [["Unidad - 1 Unidad", 31]], null],
    [
      "una distinta",
      "Galón",
      [
        ["Galón", 30],
        ["Litro", 1],
      ],
      "1 de las 31 compras usa otra",
    ],
    [
      "varias distintas",
      "Galón",
      [
        ["Litro", 9],
        ["Caja", 4],
      ],
      "13 de las 31 compras usan otra",
    ],
    ["sin medida en este concurso", null, [["Litro", 31]], null],
    ["en blanco", "Galón", [["   ", 31]], null],
  ] as const)("unidad de medida, %s", (_, unidad, medidas, aviso) => {
    // La lista (las más recientes) no trae otra unidad: cuentan todas.
    const html = renderToStaticMarkup(
      <Parecidas
        parecidas={{
          ...muchas(),
          base: "producto",
          medidas: medidas.map(([medida, compras]) => ({ medida, compras })),
        }}
        meses={5}
        analisis={null}
        producto={{ cantidad: "50", unidad }}
      />,
    );
    const t = texto(html);
    if (aviso === null) {
      expect(t).not.toContain("otra unidad de medida");
    } else {
      expect(t).toContain(`${aviso} unidad de medida: compara el alcance`);
    }
  });

  it("5 o más: tres gráficas con nombre accesible y la lectura en palabras", () => {
    const html = pintar(muchas());
    const t = texto(html);
    expect(t).toContain("Según 31 compras de esta unidad y del mismo rubro");
    expect(t).not.toContain("Sin datos suficientes");
    expect(html.match(/class="cifra"/g)).toHaveLength(3);
    expect(html.match(/role="img"/g)).toHaveLength(3);
    expect(t).toContain("Q12,750");
    expect(t).toContain(
      "La mitad: Q7,320 a Q18,401. Todas, de Q5,900 a Q30,000.",
    );
    // Q90,000 queda lejos de Q30,000: no se dibuja y se dice.
    expect(t).toContain(
      "El límite de compra directa (Q90,000) queda fuera de la escala: no se dibuja.",
    );
    expect(t).not.toContain("Límite de compra directa, Q90,000");
    expect(t).toContain(
      "Lo más común: 6 ofertas, en 12 de 30. La mitad: 3 a 9 ofertas.",
    );
    expect(t).toContain("La mitad: 12 a 41 días. Todas, de 3 días a 60 días.");
    expect(html).toContain(
      'aria-label="Monto adjudicado, 31 compras: mediana Q12,750; la mitad: Q7,320 a Q18,401; todas de Q5,900 a Q30,000."',
    );
    expect(html).toContain(
      'aria-label="Ofertas que suelen llegar, 30 compras: mediana 6 ofertas; 3 compras con 1 oferta, 5 compras con 3 ofertas, 12 compras con 6 ofertas, 7 compras con 9 ofertas y 3 compras con 12 ofertas."',
    );
    expect(html).toMatch(
      /aria-label="Días hasta adjudicar[^"]*mediana 19 días/,
    );
    // Una leyenda por gráfica de puntos.
    expect(html.match(/class="ley"/g)).toHaveLength(2);
    // Sin JS: la caja guarda el alto de la gráfica.
    expect(html).toMatch(
      /class="plot" role="img" aria-label="[^"]+" style="height:\d+px"/,
    );
    // La tabla muestra solo las 5 más recientes.
    expect(html.match(/<tr>/g)).toHaveLength(6);
  });

  it("5 o más iguales: «Todas: 1 oferta», en singular", () => {
    const igual = <T,>(v: T) => ({
      n: 6,
      mediana: v,
      p25: v,
      p75: v,
      minimo: v,
      maximo: v,
      observados: [],
    });
    const t = texto(
      pintar({
        base: "unidad_rubro",
        n: 6,
        montos: igual("88972.80"),
        ofertas: igual(1),
        diasEvaluacion: igual(2),
        lista: [compra(0)],
        valores: { monto: [88972.8], ofertas: [1], dias: [2] },
        conteoOfertas: [{ ofertas: 1, compras: 6 }],
        medidas: [],
      }),
    );
    expect(t).toContain("Todas: 1 oferta (6 de 6).");
    expect(t).toContain("Todas: 2 días.");
    expect(t).not.toContain("Todas, de 2 días");
    expect(t).toContain(
      "Todas: Q88,973. Punteada: límite de compra directa, Q90,000.",
    );
    expect(t).toContain("Límite de compra directa, Q90,000");
  });

  it("más de 150: los puntos son las más recientes y la lectura lo dice", () => {
    const resumen = muchas();
    resumen.n = 15_651;
    resumen.montos = { ...resumen.montos, n: 15_651 };
    resumen.valores = valores(
      Array.from({ length: 150 }, (_, i) => compra(i % 10)),
    );
    expect(texto(pintar(resumen))).toContain(
      "Columnas: las 150 más recientes de 15,651. La mediana y la mitad usan todas.",
    );
  });

  it("un monto extremo no aplasta la escala: queda fuera y se cuenta", () => {
    // Real (dic 2026): una compra de Q40 millones dejaba la mediana en Q0.
    const resumen = muchas();
    resumen.valores = {
      ...resumen.valores,
      monto: [40_000_000, ...resumen.valores.monto.slice(1)],
    };
    resumen.montos = { ...resumen.montos, maximo: "40000000" };
    const html = pintar(resumen);
    const t = texto(html);
    // Corte: p75 + 3 × (p75 − p25) = 18,400.60 + 3 × 11,080.60.
    expect(t).toContain("Fuera de la escala: 1 compra de más de Q51,642.");
    expect(t).toContain("Todas, de Q5,900 a Q40,000,000.");
    expect(html).toContain("; fuera de la escala: 1 compra de más de Q51,642.");
  });

  it("sin el dato en algunas: cuenta las que lo tienen", () => {
    const resumen = muchas();
    resumen.n = 4_745;
    resumen.diasEvaluacion = { ...resumen.diasEvaluacion, n: 4_744 };
    resumen.valores = valores(
      Array.from({ length: 150 }, (_, i) => compra(i % 10)),
    );
    resumen.valores.dias[0] = null;
    expect(texto(pintar(resumen))).toContain("las 149 más recientes de 4,744.");
  });

  it("0 días se escribe «Mismo día»", () => {
    const resumen = muchas();
    resumen.diasEvaluacion = {
      ...resumen.diasEvaluacion,
      mediana: 0,
      p25: 0,
      p75: 2,
      minimo: 0,
      maximo: 5,
    };
    const t = texto(pintar(resumen));
    expect(t).toContain(
      "La mitad: del mismo día a 2 días. Todas, del mismo día a 5 días.",
    );
  });

  it("0 ofertas (sin dato) en la tabla dice «Sin dato»", () => {
    const resumen = pocas(1);
    resumen.lista = [{ ...compra(0), ofertas: null }];
    resumen.ofertas = VACIA;
    const html = pintar(resumen);
    expect(html).toContain('data-l="Ofertas">Sin dato<');
    expect(texto(html)).toContain(
      "Ofertas que suelen llegar No publicado Ninguna de las parecidas publica este dato.",
    );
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
  cierrePublicado: null,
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
        cerrada: false,
        vigenteVieja: false,
        plazo: { n: 31, mediana: 6, p25: 5, p75: 8, minimo: 2, maximo: 12 },
        meses: 5,
        parecidas: pocas(2),
        pocasOfertas: null,
        ...cambios,
      }}
      volver={{
        href: "/oportunidades?q=cloro&vista=todas",
        texto: "Volver a tu búsqueda",
      }}
      urlPagina="https://radar.example/oportunidades/25454005"
      ahora={new Date("2026-11-24T12:00:00-06:00")}
      actualizacion="2026-11-24T08:30:00.000Z"
    />,
  );
}

describe("detalle", () => {
  it("pocas ofertas sin adjudicadas para comparar: las dos frases no se contradicen", () => {
    // Como «Dexrazoxano» (NOG 33109001): 20 terminadas y 0 adjudicadas.
    const t = texto(
      detalle({
        parecidas: pocas(2),
        pocasOfertas: { terminadas: 20, conUnaONinguna: 20 },
      }),
    );
    expect(t).toContain(
      "No hay suficientes compras adjudicadas con la misma descripción para comparar. Compras de esta unidad y del mismo rubro",
    );
    expect(t).toContain(
      "En 20 de 20 compras terminadas con esta misma descripción, adjudicadas o no, hubo una oferta o ninguna.",
    );
  });

  it("pocas ofertas: el conteo y que no se sabe la causa, con cualquier base", () => {
    const conteo = { terminadas: 1020, conUnaONinguna: 917 };
    for (const parecidas of [
      { ...muchas(), base: "producto" as const },
      pocas(2),
      null,
    ]) {
      const t = texto(detalle({ parecidas, pocasOfertas: conteo }));
      expect(t).toContain(
        "En 917 de 1,020 compras terminadas con esta misma descripción, adjudicadas o no, hubo una oferta o ninguna. Radar no sabe la causa. Lee las bases antes de decidir.",
      );
      expect(texto(detalle({ parecidas }))).not.toContain("terminadas");
    }
  });

  it("con varios productos, el respaldo dice por qué no compara por descripción", () => {
    const item = {
      id: "1",
      descripcion: "Cloro",
      unspsc: null,
      cantidad: "5",
      unidad: null,
    };
    const pinta = (items: Ficha["items"], parecidas: ResumenParecidas) =>
      texto(detalle({ ficha: { ...FICHA, items }, parecidas }));
    const VARIOS =
      "Este concurso pide varios productos, por eso no se compara por descripción.";
    const POCAS =
      "No hay suficientes compras adjudicadas con la misma descripción para comparar.";
    const ninguna = {
      ...pocas(0),
      montos: VACIA,
      ofertas: VACIA,
      diasEvaluacion: VACIA,
    };
    const dos = [item, { ...item, id: "2" }];
    expect(pinta(dos, pocas(2))).toContain(`${VARIOS} Compras de esta unidad`);
    expect(pinta(dos, ninguna)).toContain(`${VARIOS} Ninguna compra`);
    expect(pinta(dos, pocas(2))).not.toContain(POCAS);
    expect(pinta([item], pocas(2))).toContain(POCAS);
    expect(pinta([item], pocas(2))).not.toContain(VARIOS);
  });

  it("sin medida publicada, solo la cantidad", () => {
    const t = texto(
      detalle({
        ficha: {
          ...FICHA,
          items: [
            {
              id: "1",
              descripcion: "Cloro",
              unspsc: null,
              cantidad: "300.0000",
              unidad: null,
            },
          ],
        },
        parecidas: { ...muchas(), base: "producto" },
      }),
    );
    expect(t).toContain("Esta compra: 300.");
  });

  it("por producto, el enlace a Análisis busca la descripción sin operadores ni datos ocultos", () => {
    const html = detalle({
      ficha: {
        ...FICHA,
        items: [
          {
            id: "1",
            descripcion: `Guante "nitrilo" -talla M 10 mg/ml paciente [dato personal oculto] ${"largo ".repeat(60)}`,
            unspsc: null,
            cantidad: "5",
            unidad: "Caja",
          },
        ],
      },
      parecidas: { ...muchas(), base: "producto" },
    });
    const href = /href="(\/analisis\?q=[^"]+)"/.exec(html)?.[1] ?? "";
    const q = new URL(href, "https://radar.example").searchParams.get("q")!;
    expect(q).toMatch(/^Guante nitrilo talla M 10 mg\/ml paciente largo /);
    expect(q.length).toBeLessThanOrEqual(200);
    expect(q).toMatch(/ largo$/);
  });

  it("las tablas tienen caption para lectores y th con scope", () => {
    const html = detalle();
    expect(html).toContain(
      '<caption class="sr">Productos de este concurso</caption>',
    );
    expect(html).toContain(
      '<caption class="sr">Compras parecidas adjudicadas</caption>',
    );
    expect(html).not.toMatch(/<th(?=[ >])(?![^>]*scope="col")/);
  });

  it("abierto: ofertar, cierre por consultar, plazo y WhatsApp", () => {
    const html = detalle();
    const t = texto(html);
    expect(t).toContain("Abierto, recibe ofertas");
    expect(t).toContain(
      "Hospital General de Enfermedades · Instituto Guatemalteco de Seguridad Social, Guatemala",
    );
    expect(html).toContain(
      'href="https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=25454005"',
    );
    expect(t).toContain("Ofertar en Guatecompras");
    expect(t).toContain(
      "Cierre de ofertas Ver en Guatecompras Los datos abiertos no traen la fecha de cierre de este concurso.",
    );
    expect(t).toContain(
      "Tiempo para ofertar en esta unidad 6 días Por lo general, entre 5 y 8.",
    );
    const wa = /href="(https:\/\/wa\.me\/\?text=[^"]+)"/.exec(html)?.[1] ?? "";
    const mensaje = new URL(wa.replaceAll("&amp;", "&")).searchParams.get(
      "text",
    );
    expect(mensaje).toBe(
      "Concurso abierto en Guatecompras, NOG 25454005: Compra de cloro. https://radar.example/oportunidades/25454005",
    );
    expect(html).toContain('href="/oportunidades?q=cloro&amp;vista=todas"');
    expect(html).toContain('href="/analisis?unidad=52-154&amp;rubro=Salud');
    expect(t).toContain("Radar no muestra nombres de funcionarios.");
  });

  const plano = (html: string) => texto(html).replace(/[\u00a0\u202f]/gu, " ");

  it("abierto con cierre publicado: arriba y en los datos, con la nota", () => {
    const html = detalle({
      ficha: { ...FICHA, cierrePublicado: "2026-11-26T09:00:00-06:00" },
    });
    const t = plano(html);
    expect(t).toContain(
      "Abierto, recibe ofertas Cierra el 26 nov, 9:00 a. m. · te quedan 2 días",
    );
    expect(t).toContain(
      "Cierre de ofertas 26 nov 2026, 9:00 a. m. Ver en Guatecompras Fecha publicada en los datos abiertos, cargados el 24 nov 2026, 2:30 a. m. Puede cambiar: confírmala en Guatecompras antes de ofertar.",
    );
    // El plazo habitual sigue como referencia.
    expect(t).toContain("Tiempo para ofertar en esta unidad 6 días");
  });

  it.each([
    ["Cotización (Art. 38 LCE)", true],
    ["Licitación Pública (Art. 17 LCE)", true],
    ["Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)", false],
  ])("hora de presentación en %s: %s", (modalidad, avisa) => {
    const PRESENTACION =
      "La hora de presentación puede ser antes: revísala en Guatecompras.";
    const nota = (cierrePublicado: string | null, cerrada = false) =>
      plano(
        detalle({
          abierta: !cerrada,
          cerrada,
          ficha: { ...FICHA, modalidad, cierrePublicado },
        }),
      );
    // Una sola vez, junto al cierre de arriba.
    expect(nota("2026-11-26T09:00:00-06:00").split(PRESENTACION)).toHaveLength(
      avisa ? 2 : 1,
    );
    expect(
      nota("2026-11-26T09:00:00-06:00").includes(
        `te quedan 2 días ${PRESENTACION}`,
      ),
    ).toBe(avisa);
    // Sin fecha publicada o ya cerrada, nunca.
    expect(nota(null)).not.toContain(PRESENTACION);
    expect(nota("2026-11-24T08:00:00-06:00", true)).not.toContain(PRESENTACION);
  });

  it("vigente con el cierre ya pasado: «Cerró el…», sin invitar a ofertar", () => {
    const html = detalle({
      abierta: false,
      cerrada: true,
      ficha: { ...FICHA, cierrePublicado: "2026-11-24T08:00:00-06:00" },
    });
    const t = plano(html);
    expect(t).toContain(
      "Cerró el 24 nov, 8:00 a. m. Según los datos cargados el 24 nov 2026, 2:30 a. m. Revisa en Guatecompras si hubo prórroga.",
    );
    expect(t).not.toMatch(/Abierto|Ofertar en|antes de ofertar/);
    expect(t).toContain("Ver en Guatecompras");
  });

  it("no abierto: su estado real, sin ofertar", () => {
    const html = detalle({
      abierta: false,
      ficha: { ...FICHA, estado: "Adjudicado", cierre: { tipo: "no_aplica" } },
    });
    const t = texto(html);
    expect(t).toContain("Adjudicada · ya no recibe ofertas");
    expect(t).not.toContain("Abierto, recibe ofertas");
    expect(t).not.toContain("Ofertar en Guatecompras");
    expect(t).toContain("Esta modalidad no tiene plazo de ofertas");
    expect(t).not.toContain("hace más de 60 días");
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

  it("publicado y cierre con el mismo formato de fecha y hora", () => {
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
    expect(t).toContain("Publicado 19 nov 2026, 4:25 p. m.");
    expect(t).toContain("Cierre de ofertas 23 nov 2026, 8:00 a. m.");
  });

  it("plazo: «Todas en X días» o «Por lo general, X días»", () => {
    const plazo = { n: 6, mediana: 4, p25: 4, p75: 4, minimo: 4, maximo: 4 };
    expect(texto(detalle({ plazo }))).toContain("4 días Todas en 4 días.");
    expect(texto(detalle({ plazo: { ...plazo, minimo: 2 } }))).toContain(
      "Por lo general, 4 días.",
    );
  });

  it("título colapsable y NOG una sola vez en el encabezado", () => {
    const html = detalle({ abierta: true, ficha: FICHA });
    expect(html).toMatch(
      /<h1 id="[^"]+" class="t-page ttl" data-full="false">/,
    );
    const side = html.slice(html.indexOf('class="side'));
    expect(texto(side)).toContain("NOG 25454005");
    expect(texto(html)).toContain("Especificaciones y bases: en Guatecompras.");
  });

  it("«Antes de ofertar» solo en una abierta, con inscripción vigente en el RGAE", () => {
    const html = detalle({ abierta: true, ficha: FICHA });
    expect(html).toContain("Antes de ofertar");
    expect(html).toContain("usuario activo e inscripción vigente en el RGAE.");
    expect(html).toContain(
      "Es una guía de Radar. Los requisitos completos están en las bases.",
    );
    // La fecha de cierre va arriba, antes del bloque.
    expect(html.indexOf('class="hd"')).toBeLessThan(
      html.indexOf("Antes de ofertar"),
    );
    const cerrada = detalle({ abierta: false, ficha: FICHA });
    expect(cerrada).not.toContain("Antes de ofertar");
    expect(cerrada).not.toContain("RGAE");
  });

  it("NPG: se rotula NPG y no enlaza a Guatecompras con ?nog=", () => {
    const html = detalle({
      abierta: false,
      ficha: { ...FICHA, tipoNumero: "NPG" },
    });
    const t = texto(html);
    expect(t).toContain("NPG 25454005");
    // Las compras parecidas sí tienen NOG; el encabezado no.
    expect(texto(html.slice(0, html.indexOf('class="esp"')))).not.toContain(
      "NOG",
    );
    expect(html).not.toContain("consultaConcurso.aspx");
    expect(t).toContain("Consúltalo en Guatecompras");
    const wa = /href="(https:\/\/wa\.me\/\?text=[^"]+)"/.exec(html)?.[1] ?? "";
    expect(
      new URL(wa.replaceAll("&amp;", "&")).searchParams.get("text"),
    ).toContain("Concurso en Guatecompras, NPG 25454005");
  });

  it("vigente de hace más de 60 días: la nota y sin ofertar", () => {
    const t = texto(detalle({ abierta: false, vigenteVieja: true }));
    expect(t).toContain(
      "Publicado hace más de 60 días: confirma en Guatecompras si todavía recibe ofertas",
    );
    expect(t).not.toContain("Ofertar en Guatecompras");
    expect(t).not.toContain("Abierto, recibe ofertas");
    expect(t).not.toContain("ya no recibe ofertas");
  });
});

describe("nota de departamento", () => {
  it("no toma un municipio o una subcadena como otro departamento", () => {
    const falsos: [string, string, string][] = [
      [
        "MUNICIPALIDAD DE SAN MARTÍN SACATEPÉQUEZ",
        "MUNICIPALIDAD DE SAN MARTIN SACATEPEQUEZ",
        "QUETZALTENANGO",
      ],
      ["MUNICIPALIDAD DE SAN PEDRO SACATEPÉQUEZ", "COMPRAS", "SAN MARCOS"],
      ["MUNICIPALIDAD DE SAN JUAN SACATEPÉQUEZ", "COMPRAS", "GUATEMALA"],
      ["MUNICIPALIDAD DE SAN ANTONIO SACATEPÉQUEZ", "COMPRAS", "SAN MARCOS"],
      ["MUNICIPALIDAD DE SAN LUCAS SACATEPÉQUEZ", "COMPRAS", "SACATEPÉQUEZ"],
      ["MUNICIPALIDAD DE SANTIAGO SACATEPÉQUEZ", "COMPRAS", "SACATEPÉQUEZ"],
      ["MUNICIPALIDAD DE SANTIAGO CHIMALTENANGO", "COMPRAS", "HUEHUETENANGO"],
      ["MUNICIPALIDAD DE SANTA MARÍA CHIQUIMULA", "COMPRAS", "TOTONICAPÁN"],
      ["MUNICIPALIDAD DE TECPÁN GUATEMALA", "COMPRAS", "CHIMALTENANGO"],
      ["MUNICIPALIDAD DE ANTIGUA GUATEMALA", "COMPRAS", "SACATEPÉQUEZ"],
      ["MUNICIPALIDAD DE GUAZACAPÁN", "COMPRAS", "SANTA ROSA"],
      ["MUNICIPALIDAD DE MATAQUESCUINTLA", "COMPRAS", "JALAPA"],
    ];
    for (const [entidad, unidad, departamento] of falsos) {
      expect(notaDepartamento(entidad, unidad, departamento), entidad).toBe(
        null,
      );
    }
  });

  it("Antigua Guatemala no tapa Sacatepéquez", () => {
    expect(
      notaDepartamento(
        "MINISTERIO DE SALUD PÚBLICA Y ASISTENCIA SOCIAL",
        "HOSPITAL DE ANTIGUA GUATEMALA, SACATEPÉQUEZ",
        "GUATEMALA",
      ),
    ).toBe(
      "El departamento publicado es Guatemala; el nombre menciona Sacatepéquez.",
    );
  });

  it("sí avisa cuando el nombre nombra otro departamento", () => {
    expect(
      notaDepartamento(
        "HOSPITAL NACIONAL DE ESCUINTLA",
        "DIRECCIÓN DE ÁREA",
        "GUATEMALA",
      ),
    ).toBe(
      "El departamento publicado es Guatemala; el nombre menciona Escuintla.",
    );
    expect(
      notaDepartamento(
        "MINISTERIO DE SALUD",
        "DIRECCIÓN DE ÁREA DE SALUD DE ZACAPA",
        "CHIQUIMULA",
      ),
    ).toBe(
      "El departamento publicado es Chiquimula; el nombre menciona Zacapa.",
    );
  });
});

it.each([5, 6, 190])(
  "con %i productos deja hasta cinco visibles y conserva el orden",
  (n) => {
    const items = Array.from({ length: n }, (_, i) => ({
      id: String(i),
      descripcion: `Producto ${i + 1}`,
      cantidad: "1",
      unidad: null,
      unspsc: null,
    }));
    const html = detalle({ ficha: { ...FICHA, items }, parecidas: null });
    const tablas =
      html.match(/<table class="tbl prod">[\s\S]*?<\/table>/g) ?? [];
    expect(tablas).toHaveLength(n === 5 ? 1 : 2);
    for (const tabla of tablas) expect(tabla).toContain('<caption class="sr">');
    expect(tablas[0]?.match(/<td>Producto /g)).toHaveLength(5);
    expect(tablas.join("").match(/Producto \d+/g)).toEqual(
      items.map((item) => item.descripcion),
    );
    if (n === 5) expect(html).not.toContain("<details");
    else {
      expect(html).toContain('<details class="otros-productos"><summary>');
      expect(html).toContain(
        n === 6 ? "Ver el otro producto" : "Ver los otros 185 productos",
      );
    }
  },
);
