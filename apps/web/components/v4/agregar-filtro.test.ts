import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const { elegirSugerencia } = await import("./ExplorarCliente");

/** Lo que /analisis/sugerencias devuelve (nombres con aTitulo). */
const igss = {
  valor: "2342855",
  nombre: "Instituto Guatemalteco de Seguridad Social -IGSS-",
};
const hospitales = [
  { valor: "52-17", nombre: "Hospital General de Enfermedades" },
  { valor: "52-23", nombre: "Hospital de Rehabilitación" },
  { valor: "6-1", nombre: "Hospital Roosevelt" },
];

describe("«+ Filtro»: elegir de las sugerencias", () => {
  it("«IGSS» con una sola sugerencia que lo contiene: se acepta", () => {
    expect(elegirSugerencia("IGSS", [igss])).toBe(igss);
    expect(elegirSugerencia("  igss ", [igss])).toBe(igss);
    expect(elegirSugerencia("seguridad", [igss])).toBe(igss);
  });

  it("sin tildes ni mayúsculas, y la igual gana aunque haya varias", () => {
    expect(elegirSugerencia("rehabilitacion", hospitales)).toBe(hospitales[1]);
    expect(
      elegirSugerencia("Hospital Roosevelt (6-1)", [
        ...hospitales,
        { valor: "6-2", nombre: "Hospital Roosevelt" },
      ]),
    ).toBe(hospitales[2]);
  });

  it("«hospital» con varias: cuántas; sin ninguna: 0", () => {
    expect(elegirSugerencia("hospital", hospitales)).toBe(3);
    expect(elegirSugerencia("zzzz", hospitales)).toBe(0);
    expect(elegirSugerencia("IGSS", [])).toBe(0);
  });
});
