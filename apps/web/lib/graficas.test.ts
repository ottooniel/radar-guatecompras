import type { Parecidas } from "@radar-guatecompras/core/estimacion";
import { describe, expect, it } from "vitest";
import {
  columnas,
  corteExtremos,
  diasTexto,
  dominioPuntos,
  escalaComun,
  LIMITE,
  marcas,
  marcasRedondas,
  medidasPuntos,
  montoCorto,
  porcentaje,
  topeTexto,
} from "./graficas";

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
