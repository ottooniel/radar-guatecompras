import { describe, expect, it } from "vitest";
import { aNombre, aProveedorNombre, aTitulo } from "./titulo";

describe("aNombre", () => {
  it.each([
    ["HOSPITAL GENERAL SAN JUAN DE DIOS", "Hospital General San Juan de Dios"],
    ["MINISTERIO DE SALUD PÚBLICA", "Ministerio de Salud Pública"],
    [
      "INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL -IGSS-",
      "Instituto Guatemalteco de Seguridad Social",
    ],
    ["COMPRAS -RENAP-", "Compras -RENAP-"],
    ["DMP GUANAGAZAPA", "DMP Guanagazapa"],
    [
      "MUNICIPALIDAD DE SAN JOSÉ EL RODEO, SAN MARCOS",
      "Municipalidad de San José El Rodeo, San Marcos",
    ],
    [
      "MINISTERIO DE COMUNICACIONES, INFRAESTRUCTURA Y VIVIENDA",
      "Ministerio de Comunicaciones, Infraestructura y Vivienda",
    ],
    [
      'HOSPITAL NACIONAL DE ORTOPEDIA Y REHABILITACIÓN "DR. JORGE VON AHN"',
      'Hospital Nacional de Ortopedia y Rehabilitación "Dr. Jorge Von Ahn"',
    ],
    ["TESORERÍA MUNI. PURULHA", "Tesorería Muni. Purulhá"],
    [
      "DIRECCION MUNICIPAL DE PLANIFICACION",
      "Dirección Municipal de Planificación",
    ],
    [
      "MUNICIPALIDAD DE SAN MARTÍN SACATEPEQUEZ, QUETZALTENANGO",
      "Municipalidad de San Martín Sacatepéquez, Quetzaltenango",
    ],
    [
      "UNIDAD EJECUTORA DE CONSERVACION VIAL",
      "Unidad Ejecutora de Conservación Vial",
    ],
    ["la esperanza", "La Esperanza"],
  ])("%s", (entrada, salida) => {
    expect(aNombre(entrada)).toBe(salida);
  });
});

it("aProveedorNombre: proveedores como nombre propio, con o sin coma", () => {
  expect(aProveedorNombre("SAGAR INVERSIONES, SOCIEDAD ANONIMA")).toBe(
    "Sagar Inversiones, Sociedad Anónima",
  );
  expect(aProveedorNombre("CENTRO DISTRIBUIDOR SOCIEDAD ANONIMA")).toBe(
    "Centro Distribuidor, Sociedad Anónima",
  );
  expect(aProveedorNombre("PERUCH,HERNÁNDEZ,,GERMAN,BRAYAN")).toBe(
    "Peruch Hernández German Brayan",
  );
  expect(aProveedorNombre("A&C CONSULTING GROUP, SOCIEDAD ANÓNIMA")).toBe(
    "A&C Consulting Group, Sociedad Anónima",
  );
});

it("aTitulo conserva siglas de instituciones", () => {
  expect(aTitulo("COMPRA DE GUANTES PARA EL MSPAS Y LA USAC")).toBe(
    "Compra de guantes para el MSPAS y la USAC",
  );
});
