import { describe, expect, it } from "vitest";
import { estimarPlazo, textoPlazo } from "./estimacion";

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
      valor: "6 días (mediana)",
      detalle: "la mitad, entre 5 y 8 · estimado con 31 compras",
    });
  });

  it("quita «la mitad» en la versión corta del celular", () => {
    expect(
      textoPlazo(estimarPlazo({ ...base, n: 5 }), { corto: true }).detalle,
    ).toBe("entre 5 y 8 · estimado con 5 compras");
  });

  it("con menos de 5 no da mediana y muestra lo observado", () => {
    const e = estimarPlazo({ ...base, n: 4 });
    expect(e.tipo).toBe("insuficiente");
    expect(textoPlazo(e)).toEqual({
      valor: "De 2 a 15 días en 4 compras",
      detalle: "pocas para una mediana",
    });
  });

  it("con un solo valor observado lo dice primero", () => {
    const e = estimarPlazo({ ...base, n: 2, minimo: 13, maximo: 13 });
    expect(textoPlazo(e)).toEqual({
      valor: "13 días en 2 compras",
      detalle: "pocas para una mediana",
    });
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
