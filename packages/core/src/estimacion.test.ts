import { describe, expect, it } from "vitest";
import { estimarPlazo, textoParecidas, textoPlazo } from "./estimacion";

const base = { mediana: 6, p25: 5, p75: 8, minimo: 2, maximo: 15 };

describe("estimarPlazo", () => {
  it("da mediana y la mitad central con 5 casos o más", () => {
    const e = estimarPlazo({ ...base, n: 31 });
    expect(e).toEqual({
      tipo: "mediana",
      n: 31,
      mediana: 6,
      desde: 5,
      hasta: 8,
    });
    expect(textoPlazo(e)).toEqual({
      valor: "6 días",
      detalle: "entre 5 y 8 días",
    });
  });

  it("el rango sale de los percentiles, no de un texto fijo", () => {
    const e = estimarPlazo({ ...base, n: 9, p25: 11.4, p75: 20.6 });
    expect(textoPlazo(e).detalle).toBe("entre 11 y 21 días");
    expect(
      textoPlazo(estimarPlazo({ ...base, n: 9, p25: 7, p75: 7 })).detalle,
    ).toBe("por lo general, 7 días");
  });

  it("con menos de 5 no da cifra", () => {
    for (const n of [1, 2, 4]) {
      const e = estimarPlazo({ ...base, n });
      expect(e.tipo).toBe("insuficiente");
      expect(textoPlazo(e)).toEqual({
        valor: "Sin datos suficientes",
        detalle: "pocas compras anteriores",
      });
    }
  });

  it("sin compras dice «Sin datos» y nada más", () => {
    expect(textoPlazo(estimarPlazo(null))).toEqual({
      valor: "Sin datos",
      detalle: "",
    });
  });

  it("redondea percentiles con decimales", () => {
    const e = estimarPlazo({
      n: 10,
      mediana: 6.5,
      p25: 4.25,
      p75: 9.75,
      minimo: 1,
      maximo: 20,
    });
    expect(e).toMatchObject({ mediana: 7, desde: 4, hasta: 10 });
  });

  it("sin grupo no inventa nada", () => {
    expect(estimarPlazo(null)).toEqual({ tipo: "sin_datos" });
  });
});

describe("comas de miles (v4.2)", () => {
  it("en días y en el conteo de parecidas", () => {
    expect(
      textoPlazo(
        estimarPlazo({
          n: 40,
          mediana: 1200,
          p25: 1000,
          p75: 1500,
          minimo: 1,
          maximo: 2000,
        }),
      ),
    ).toEqual({ valor: "1,200 días", detalle: "entre 1,000 y 1,500 días" });
    expect(
      textoParecidas(
        {
          base: "unidad_rubro",
          n: 1234,
          mediana: "5900",
          p25: "3000",
          p75: "18400",
          minimo: "1",
          maximo: "90000",
        },
        { meses: 5 },
      ),
    ).toEqual({
      valor: "1,234 en 5 meses",
      detalle: "mediana Q5,900 · la mitad, entre Q3,000 y Q18,400",
    });
  });
});
