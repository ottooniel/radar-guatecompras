import { describe, expect, it } from "vitest";
import { guarda } from "./NoEncontrado";

describe("NOG fuera de Radar: cuántos meses guarda", () => {
  it("con el conteo real de meses cargados", () => {
    expect(guarda(5)).toBe("los últimos 5 meses");
    expect(guarda(3)).toBe("los últimos 3 meses");
    expect(guarda(1)).toBe("el último mes");
  });

  it("sin dato, sin número", () => {
    expect(guarda(null)).toBe("los últimos meses");
    expect(guarda(0)).toBe("los últimos meses");
  });
});
