import { describe, expect, it } from "vitest";
import { quien, quienEnDos, rotuloModalidad, textoDias } from "./compras";

// Nombres reales del fixture de nov 2026.
describe("la bandeja y la ficha tampoco repiten", () => {
  const compra = {
    unidad: "MUNICIPALIDAD",
    entidad: "MUNICIPALIDAD DE SAN CRISTÓBAL CUCHO, SAN MARCOS",
    departamento: "SAN MARCOS",
  };
  it("una sola línea, con el departamento una vez", () => {
    const nombre = "Municipalidad de San Cristóbal Cucho, San Marcos";
    expect(quienEnDos(compra)).toEqual({ arriba: nombre, abajo: null });
    expect(quien(compra)).toBe(nombre);
  });
  it("si manda la unidad, conserva el departamento", () => {
    expect(
      quienEnDos({
        unidad: "MUNICIPALIDAD DE SIPACAPA",
        entidad: "MUNICIPALIDAD DE SIPACAPA, SAN MARCOS",
        departamento: "SAN MARCOS",
      }),
    ).toEqual({ arriba: "Municipalidad de Sipacapa, San Marcos", abajo: null });
  });
  it("lo que falta se dice", () => {
    const nada = { unidad: null, entidad: null, departamento: null };
    expect(quienEnDos(nada).arriba).toBe("Entidad no publicada");
    expect(quienEnDos({ ...nada, unidad: "HOSPITAL" })).toEqual({
      arriba: "Hospital",
      abajo: "Entidad no publicada",
    });
  });
});

it("rotuloModalidad arregla espacios sin tocar lo demás", () => {
  expect(
    rotuloModalidad("Arrendamientos por Licitación Pública(Art.43 inciso d )"),
  ).toBe("Arrendamientos por Licitación Pública (Art. 43 inciso d)");
  const bien = "Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)";
  expect(rotuloModalidad(bien)).toBe(bien);
});

it("0 días es «Mismo día»", () => {
  expect([0, 1, 1200].map(textoDias)).toEqual(["Mismo día", "1", "1,200"]);
});
