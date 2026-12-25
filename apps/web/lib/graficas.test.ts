import type { Parecidas } from "@radar-guatecompras/core/estimacion";
import { describe, expect, it } from "vitest";
import {
  columnas,
  corteExtremos,
  diasTexto,
  dominioPuntos,
  escalaCercana,
  escalaComun,
  LIMITE,
  marcaCercana,
  marcas,
  marcasCercanas,
  marcasRedondas,
  medidasPuntos,
  montoCorto,
  porcentaje,
  topeTexto,
} from "./graficas";
import { entero, puntos, quetzales, type Medida } from "./parecidas";

describe("escala de los puntos", () => {
  it("empieza en Q0 si el mínimo es menos de un tercio del máximo", () => {
    const d = dominioPuntos([19_250, 72_000, 89_957], LIMITE);
    expect(d.desde).toBe(0);
    // El límite cae justo después del máximo: se estira la escala.
    expect(d.limite).toBe(LIMITE);
    expect(d.hasta).toBeGreaterThan(LIMITE);
  });

  it("si no, cerca del mínimo; el límite lejos no se dibuja", () => {
    const d = dominioPuntos([1_102_800, 1_902_750, 2_502_800], LIMITE);
    expect(d.desde).toBeGreaterThan(900_000);
    expect(d.desde).toBeLessThan(1_102_800);
    expect(d.limite).toBeNull();
  });

  it("millones desde Q0: el límite queda pegado al cero y no se dibuja", () => {
    const d = dominioPuntos([1_102_800, 1_902_750, 5_999_500], LIMITE);
    expect(d.desde).toBe(0);
    expect(d.limite).toBeNull();
  });

  it("todos iguales: un poco de margen a cada lado", () => {
    expect(dominioPuntos([2, 2, 2], null)).toEqual({
      desde: 0,
      hasta: 2.2,
      limite: null,
    });
    expect(dominioPuntos([0, 0], null).hasta).toBe(1);
  });
});

describe("medidas del enjambre", () => {
  it("una pila alta achica los puntos y no pasa de 80 px", () => {
    const valores = Array.from({ length: 16 }, () => 88_972.8);
    expect(medidasPuntos(valores, dominioPuntos(valores, LIMITE))).toEqual({
      radio: 2,
      alto: 80,
      histograma: false,
    });
    // Una más ya no cabe ni con 2 px: histograma.
    valores.push(88_972.8);
    expect(
      medidasPuntos(valores, dominioPuntos(valores, LIMITE)).histograma,
    ).toBe(true);
  });

  it("más de 80 puntos van en histograma aunque no se apilen", () => {
    const valores = Array.from({ length: 81 }, (_, i) => i * 1_000);
    const dominio = dominioPuntos(valores, null);
    expect(medidasPuntos(valores, dominio).histograma).toBe(true);
    expect(medidasPuntos(valores.slice(1), dominio).histograma).toBe(false);
  });

  it("150 compras con 90 iguales: histograma con todas, ninguna oculta", () => {
    const valores = [
      ...Array.from({ length: 90 }, () => 50_000),
      ...Array.from({ length: 60 }, (_, i) => 10_000 + i * 1_300),
    ];
    const dominio = dominioPuntos(valores, LIMITE);
    expect(medidasPuntos(valores, dominio)).toEqual({
      radio: 2,
      alto: 80,
      histograma: true,
    });
    for (const ancho of [216, 400, 1000]) {
      const lista = columnas(valores, dominio, ancho);
      expect(lista.reduce((suma, c) => suma + c.compras, 0)).toBe(150);
      expect(Math.max(...lista.map((c) => c.compras))).toBeGreaterThanOrEqual(
        90,
      );
      for (const c of lista) {
        expect(c.minimo).toBeGreaterThanOrEqual(c.x1);
        expect(c.maximo).toBeLessThanOrEqual(c.x2);
      }
    }
  });

  it("pocos valores distintos: una columna por valor", () => {
    const valores = [...Array.from({ length: 140 }, () => 3), 5, 5, 8];
    const lista = columnas(valores, dominioPuntos(valores, null), 300);
    expect(lista.map((c) => [c.minimo, c.compras])).toEqual([
      [3, 140],
      [5, 2],
      [8, 1],
    ]);
  });

  it("pocos puntos separados: radio grande y alto mínimo", () => {
    const valores = [10, 50, 90];
    expect(medidasPuntos(valores, dominioPuntos(valores, null))).toEqual({
      radio: 4.5,
      alto: 30,
      histograma: false,
    });
  });
});

it("marcas cortas y redondas", () => {
  expect([0, 900, 20_000, 1_500_000, 2_000_000].map(montoCorto)).toEqual([
    "Q0",
    "Q900",
    "Q20k",
    "Q1.5M",
    "Q2M",
  ]);
  expect(marcas({ desde: 0, hasta: 94_500, limite: null }, 3, false)).toEqual([
    0, 50_000,
  ]);
  expect(marcas({ desde: 0, hasta: 5.2, limite: null }, 8, true)).toEqual([
    0, 1, 2, 3, 4, 5,
  ]);
  expect([94_500, 1_000_000, 2_712_000].map(topeTexto)).toEqual([
    "Q95k",
    "Q1 millón",
    "Q2.7 millones",
  ]);
  expect([
    porcentaje(1, 300),
    porcentaje(3, 300),
    porcentaje(299, 300),
  ]).toEqual(["menos de 1 %", "1 %", "100 %"]);
  expect([0, 1, 29.5].map(diasTexto)).toEqual([
    "Mismo día",
    "1 día",
    "29.5 días",
  ]);
});

describe("escala común de la bandeja", () => {
  const fila = (mediana: number, p75 = mediana * 1.2): Parecidas => ({
    base: "unidad_rubro",
    n: 8,
    mediana: String(mediana),
    p25: String(mediana * 0.8),
    p75: String(p75),
    minimo: "1",
    maximo: String(p75 * 2),
  });

  it("de Q0 al mayor p75, con el límite si entra", () => {
    const { dominio, cabe } = escalaComun([fila(72_000), fila(8_100), null]);
    expect(dominio).toEqual({
      desde: 0,
      hasta: LIMITE * 1.05,
      limite: LIMITE,
    });
    expect(cabe(fila(8_100))).toBe(true);
  });

  it("una mediana de más de 10 veces las demás usa su propia escala", () => {
    const grande = fila(1_902_750);
    const { dominio, cabe } = escalaComun([fila(72_000), fila(8_100), grande]);
    expect(cabe(grande)).toBe(false);
    expect(dominio?.hasta).toBe(LIMITE * 1.05);
  });

  it("una mediana de menos de la décima parte de las demás también", () => {
    const chica = fila(67_892);
    const { dominio, cabe } = escalaComun([
      fila(1_950_000),
      fila(1_950_000),
      chica,
    ]);
    expect(cabe(chica)).toBe(false);
    expect(cabe(fila(1_950_000))).toBe(true);
    expect(dominio?.limite).toBeNull();
  });

  it("las filas con menos de 5 compras no cuentan para la escala", () => {
    // Datos reales («medicamentos», 21 dic): las filas de 2 y 3 compras no
    // dibujan regla y sacaban a la única que sí.
    const pocas = (mediana: number) => ({ ...fila(mediana), n: 2 });
    const unica = fila(5_900, 61_625);
    const { dominio, cabe } = escalaComun([
      pocas(86_787),
      pocas(39_880),
      pocas(89_825),
      unica,
    ]);
    expect(cabe(unica)).toBe(true);
    expect(cabe(pocas(86_787))).toBe(false);
    expect(dominio?.hasta).toBe(LIMITE * 1.05);
  });

  it("una mediana lejana cabe si su mitad entra en la escala sin aplastarse", () => {
    // Datos reales («tomografia», 21 dic): Q7,200 con la mitad hasta
    // Q27,500 junto a filas de Q76,855: su escala propia era la misma.
    const otras = [
      fila(76_855, 88_400),
      fila(88_830, 90_000),
      fila(54_000, 82_771),
    ];
    const chica = fila(7_200, 27_500);
    const { dominio, cabe } = escalaComun([...otras, chica, chica]);
    expect(cabe(chica)).toBe(true);
    expect(dominio?.hasta).toBe(LIMITE * 1.05);
  });

  it("sin filas con mediana no hay escala", () => {
    expect(escalaComun([null]).dominio).toBeNull();
  });
});

describe("marcasRedondas", () => {
  it("da al menos 3 marcas redondas aun en el ancho de 320 px", () => {
    // Guantes del Hospital San Juan de Dios (24 parecidas reales).
    expect(
      marcasRedondas({ desde: 0, hasta: 93_000, limite: 90_000 }, 216, false),
    ).toEqual([0, 20_000, 40_000, 60_000, 80_000]);
    // Construcción, de Q1.1 a Q6 millones.
    expect(
      marcasRedondas({ desde: 0, hasta: 6_200_000, limite: null }, 216, false),
    ).toEqual([0, 2_000_000, 4_000_000, 6_000_000]);
    // Días, enteros.
    expect(
      marcasRedondas({ desde: 0, hasta: 41.4, limite: null }, 216, true),
    ).toEqual([0, 20, 40]);
  });
});

describe("corteExtremos", () => {
  it("p75 + 3 veces la mitad, con datos reales", () => {
    // NOG 33116814: la mitad Q43,750 a Q88,578; extremos de Q600k y Q880k.
    expect(corteExtremos({ mediana: 77_952, p25: 43_750, p75: 88_578 })).toBe(
      88_578 + 3 * (88_578 - 43_750),
    );
  });

  it("con la mitad en un solo valor, al menos el doble del p75", () => {
    // NOG 32626436: la mitad Q81,875 a Q89,775 y una compra de Q40 millones.
    expect(corteExtremos({ mediana: 86_400, p25: 81_875, p75: 89_775 })).toBe(
      2 * 89_775,
    );
    expect(corteExtremos({ mediana: 5, p25: 5, p75: 5 })).toBe(10);
  });

  it("días en «Mismo día»: el mínimo extra", () => {
    expect(corteExtremos({ mediana: 0, p25: 0, p75: 0 }, 10)).toBe(10);
  });
});

describe("escala cercana de los montos", () => {
  // Las 32 compras de la unidad del NOG 33118655 (dic 2026).
  const JUNTOS = [
    89760, 89700, 89700, 89760, 89760, 89760, 89950, 89700, 89700, 90000, 89928,
    89975, 61600, 89200, 89700, 89880, 89700, 89700, 89700, 89700, 89700, 89700,
    89700, 82140, 87500, 88500, 83988.8, 89790, 89970.12, 86478, 90000, 86000,
  ];
  // Tóner, NOG 32801041.
  const TONER = [
    74451, 74451, 74451, 74451, 37000, 67990, 36990, 22295, 77940, 82432, 29670,
    39900, 86250, 31100, 11821.6, 65450, 24050, 12650, 38900, 7936, 77775,
    78204, 51831.36, 53955, 66300,
  ];
  // Dos por debajo y dos por encima, con uno de cada lado entre las recientes.
  const AMBOS = [
    89700, 200000, 89760, 60000, 89700, 89800, 89750, 91500, 89700, 70000,
    89760, 89900, 89720, 89710,
  ];

  /** Como percentile_cont de Postgres. */
  const percentil = (valores: number[], p: number) => {
    const orden = [...valores].sort((a, b) => a - b);
    const i = (orden.length - 1) * p;
    const abajo = orden[Math.floor(i)]!;
    return abajo + (orden[Math.ceil(i)]! - abajo) * (i - Math.floor(i));
  };
  const q = (v: number) => quetzales(String(v));
  /** `recientes`: las que recibe la gráfica (hasta 150 de todas). */
  const medida = (todas: number[], recientes = todas): Medida => ({
    etiqueta: "Monto adjudicado",
    cifra: {
      n: todas.length,
      mediana: percentil(todas, 0.5),
      p25: percentil(todas, 0.25),
      p75: percentil(todas, 0.75),
      minimo: Math.min(...todas),
      maximo: Math.max(...todas),
      observados: [],
    },
    valor: q,
    numero: q,
    valores: recientes,
    total: todas.length,
  });
  const grafica = (todas: number[], recientes = todas) => {
    const g = puntos(medida(todas, recientes), "monto")!;
    if (g.spec.tipo !== "puntos") {
      throw new Error("no es una gráfica de puntos");
    }
    const { spec } = g;
    // Ninguna compra se pierde: dibujada, más baja o más alta.
    if (spec.cerca) {
      expect(spec.valores.length + spec.cerca.bajas + spec.cerca.altas).toBe(
        recientes.length,
      );
    }
    return { ...g, spec };
  };

  it("32 montos juntos: desde Q88,750, con el límite y 7 más bajas", () => {
    const { spec, lectura, descripcion } = grafica(JUNTOS);
    expect(spec.mitad).toEqual({ mediana: 89_700, p25: 89_575, p75: 89_767.5 });
    expect(spec.dominio).toEqual({
      desde: 88_750,
      hasta: 90_125,
      limite: LIMITE,
    });
    expect(spec.cerca).toEqual({ paso: 250, bajas: 7, altas: 0 });
    expect(spec.recientes).toBe(5);
    expect(lectura).toBe(
      "La mitad: Q89,575 a Q89,768. Todas, de Q61,600 a Q90,000. La escala empieza en Q88,750 porque los montos están muy juntos. 7 compras quedan por debajo de Q88,750, fuera de la escala. Punteada: límite de compra directa, Q90,000.",
    );
    expect(descripcion).toContain(
      "; la escala empieza en Q88,750; fuera de la escala: 7 compras por debajo de Q88,750.",
    );
  });

  it("Tóner: idéntico a antes de la escala cercana", () => {
    // Copiado de la salida de main (64bcfa2).
    expect(puntos(medida(TONER), "monto")).toStrictEqual({
      spec: {
        tipo: "puntos",
        formato: "monto",
        valores: TONER,
        recientes: 5,
        dominio: { desde: 0, hasta: 93_600, limite: LIMITE },
        mitad: { mediana: 53_955, p25: 31_100, p75: 74_451 },
        radio: 4,
        histograma: false,
      },
      alto: 128,
      lectura:
        "La mitad: Q31,100 a Q74,451. Todas, de Q7,936 a Q86,250. Punteada: límite de compra directa, Q90,000.",
      descripcion:
        "Monto adjudicado, 25 compras: mediana Q53,955; la mitad: Q31,100 a Q74,451; todas de Q7,936 a Q86,250; la línea punteada es el límite de compra directa, Q90,000.",
    });
  });

  it("la mitad en un solo monto: el margen sale del 0.2 % y se acerca", () => {
    // Como el NOG 32162782.
    const { spec, lectura } = grafica([
      89_947, 89_947, 85_000, 89_947, 89_947, 89_947, 89_947, 89_947,
    ]);
    expect(spec.dominio.desde).toBe(89_200);
    expect(spec.dominio.limite).toBe(LIMITE);
    expect(spec.cerca).toEqual({ paso: 200, bajas: 1, altas: 0 });
    expect(lectura).toContain(
      "1 compra queda por debajo de Q89,200, fuera de la escala.",
    );
  });

  it("sin montos por debajo, solo dice dónde empieza", () => {
    const { spec, lectura } = grafica([89_700, 89_710, 89_720, 89_730, 89_740]);
    expect(spec.cerca).toMatchObject({ bajas: 0, altas: 0 });
    expect(lectura).toContain("porque los montos están muy juntos. Punteada:");
    expect(lectura).not.toContain("fuera de la escala");
  });

  it("no se acerca si todas son iguales, hay menos de 5 o la mitad es amplia", () => {
    const iguales = grafica([50_000, 50_000, 50_000, 50_000, 50_000]);
    expect(iguales.spec.dominio).toEqual(dominioPuntos([50_000], LIMITE));
    expect(
      puntos(medida([89_700, 89_760, 89_800, 60_000]), "monto"),
    ).toBeNull();
    // Seis en total, pero solo cuatro llegan a la gráfica.
    const seis = [89_700, 89_760, 89_800, 89_750, 89_720, 89_730];
    const justo = grafica([97_000, 97_000, 97_000, 100_000, 100_000]);
    for (const g of [iguales, grafica(seis, seis.slice(0, 4)), justo]) {
      expect("cerca" in g.spec).toBe(false);
      expect(g.lectura + g.descripcion).not.toMatch(/muy juntos|empieza en/);
    }
    // Los días nunca.
    const dias = puntos(medida([300, 301, 301, 302, 100]), "dias")!;
    expect("cerca" in dias.spec).toBe(false);
  });

  it("lejos del límite, el límite no entra y se dice", () => {
    // Como el NOG 32724713.
    const { spec, lectura } = grafica([
      499_875, 499_900, 499_800, 499_875, 480_000, 499_950, 499_700, 499_990,
    ]);
    expect(spec.cerca?.bajas).toBe(1);
    expect(spec.dominio.limite).toBeNull();
    expect(lectura).toContain(
      "El límite de compra directa (Q90,000) queda fuera de la escala: no se dibuja.",
    );
  });

  it("el límite entra hasta 5 % arriba del percentil 75", () => {
    const con = (p75: number) =>
      escalaCercana(
        [p75 - 100, p75 - 50, p75 - 20, p75 - 10, p75],
        { mediana: p75 - 20, p25: p75 - 50, p75 },
        LIMITE,
      )!.dominio;
    expect(con(85_800).limite).toBe(LIMITE);
    expect(con(85_800).hasta).toBeGreaterThan(LIMITE);
    expect(con(85_600).limite).toBeNull();
    expect(con(85_600).hasta).toBeLessThan(86_000);
  });

  it("altas y bajas a la vez: un solo conteo de las altas y los rellenos correctos", () => {
    const { spec, lectura, descripcion } = grafica(AMBOS);
    // Q200,000 la quita corteExtremos; Q91,500, la escala.
    expect(spec.cerca).toMatchObject({ bajas: 2, altas: 2 });
    // De las 5 más recientes, Q200,000 y Q60,000 no se dibujan.
    expect(spec.recientes).toBe(3);
    expect(spec.valores.slice(0, 3)).toEqual([89_700, 89_760, 89_700]);
    expect(lectura.match(/Fuera de la escala:/g)).toHaveLength(1);
    expect(lectura).toContain(
      "2 compras quedan por debajo de Q88,750, fuera de la escala. Fuera de la escala: 2 compras de más de Q90,125.",
    );
    expect(descripcion).toContain(
      "fuera de la escala: 2 compras por debajo de Q88,750 y 2 compras de más de Q90,125.",
    );
  });

  it("con solo las más recientes, dice sobre cuántas es el conteo", () => {
    const todas = Array.from({ length: 200 }, (_, i) =>
      i % 40 === 0 ? 60_000 : i % 40 === 1 ? 200_000 : 89_500 + (i % 9) * 40,
    );
    const { spec, lectura, descripcion } = grafica(todas, todas.slice(0, 150));
    expect(spec.cerca).toMatchObject({ bajas: 4, altas: 4 });
    expect(lectura).toContain("De las 150 más recientes, 4 compras quedan por");
    expect(lectura).toContain(
      "Fuera de la escala, de las 150 más recientes: 4 compras de más de",
    );
    expect(lectura).toContain(
      `las 150 más recientes de ${entero(200)}. La mediana y la mitad usan todas.`,
    );
    expect(descripcion).toContain(
      "fuera de la escala, de las 150 más recientes: 4 compras por debajo de",
    );
  });

  it("marcas exactas, sin repetir y desde el inicio de la escala", () => {
    const textos = (desde: number, hasta: number, paso: number, n: number) =>
      marcasCercanas({ desde, hasta, limite: null }, paso, n).map((v) =>
        marcaCercana(v, paso),
      );
    expect(textos(88_750, 90_125, 250, 8)).toEqual([
      "Q88,750",
      "Q89,000",
      "Q89,250",
      "Q89,500",
      "Q89,750",
      "Q90,000",
    ]);
    // En celular, una cada dos.
    expect(textos(88_750, 90_125, 250, 3)).toEqual([
      "Q88,750",
      "Q89,250",
      "Q89,750",
    ]);
    expect(textos(480_000, 488_750, 2_500, 8)).toEqual([
      "Q480k",
      "Q482.5k",
      "Q485k",
      "Q487.5k",
    ]);
    expect(textos(1_900_000, 2_125_000, 50_000, 8)).toEqual([
      "Q1.9M",
      "Q1.95M",
      "Q2M",
      "Q2.05M",
      "Q2.1M",
    ]);
  });
});
