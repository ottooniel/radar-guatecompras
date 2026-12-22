import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { esCompraAbierta, esModalidadAbierta } from "./modalidades";

const fixture = JSON.parse(
  readFileSync(
    new URL("../../etl/test/fixtures/2026-11-muestra.json", import.meta.url),
    "utf8",
  ),
) as {
  records: {
    compiledRelease: { tender: { procurementMethodDetails: string } };
  }[];
};

it("separa las modalidades reales del fixture", () => {
  const textos = [
    ...new Set(
      fixture.records.map(
        (record) => record.compiledRelease.tender.procurementMethodDetails,
      ),
    ),
  ].sort();

  expect(textos.filter(esModalidadAbierta)).toEqual([
    // Con los patrones del ETL entra por «%Licitación%».
    "Arrendamientos por Licitación Pública(Art.43 inciso d )",
    "Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)",
    "Cotización (Art. 38 LCE)",
    "Licitación Pública (Art. 17 LCE)",
  ]);
  expect(textos.filter((texto) => !esModalidadAbierta(texto))).toEqual([
    "Adquisiciones con proveedor único (Art.43 inciso c)",
    "Adquisición Directa por Ausencia de Oferta",
    "Arrendamiento o Adquisición de Bienes Inmuebles (Art.43 inciso e)",
    "Bienes y Suministros Importados (Art. 5 LCE)",
    "Convenios y Tratados Internacionales (Art. 1 LCE)",
    "Negociaciones entre Entidades Públicas (Art. 2 LCE)",
    "Procedimientos Regulados por el artículo 44 LCE (Casos de Excepción)",
    "Procedimientos regulados por el artículo 54 LCE",
  ]);
});

it("se comporta como ILIKE: sin mayúsculas, anclado y sin modalidad", () => {
  expect(esModalidadAbierta("COTIZACIÓN (ART. 38 LCE)")).toBe(true);
  expect(esModalidadAbierta("Subasta Electrónica Inversa")).toBe(true);
  expect(esModalidadAbierta("Otra Cotización")).toBe(false);
  expect(esModalidadAbierta("Oferta Electrónica (Art. 43 LCE Inciso c)")).toBe(
    false,
  );
  expect(esModalidadAbierta("")).toBe(false);
  expect(esModalidadAbierta(null)).toBe(false);
});

it("compra abierta: vigente, NOG, modalidad con plazo y reciente", () => {
  const ahora = new Date("2026-11-24T12:00:00-06:00");
  const base = {
    estado: "Vigente",
    tipoNumero: "NOG",
    modalidad: "Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)",
    fechaPublicacion: "2026-11-20T10:00:00-06:00",
    cierrePublicado: null,
  };
  expect(esCompraAbierta(base, ahora)).toBe(true);
  expect(esCompraAbierta({ ...base, tipoNumero: "NPG" }, ahora)).toBe(false);
  expect(esCompraAbierta({ ...base, estado: "Adjudicado" }, ahora)).toBe(false);
  expect(
    esCompraAbierta(
      { ...base, fechaPublicacion: "2026-08-01T10:00:00Z" },
      ahora,
    ),
  ).toBe(false);
  // Con cierre publicado no cuenta cuándo se publicó.
  expect(
    esCompraAbierta(
      {
        ...base,
        fechaPublicacion: "2026-08-01T10:00:00Z",
        cierrePublicado: "2026-11-25T08:00:00-06:00",
      },
      ahora,
    ),
  ).toBe(true);
  // Hasta el cierre publicado; a la hora exacta ya no.
  const cierra = (cierrePublicado: string) =>
    esCompraAbierta({ ...base, cierrePublicado }, ahora);
  expect(cierra("2026-11-24T12:00:01-06:00")).toBe(true);
  expect(cierra("2026-11-24T12:00:00-06:00")).toBe(false);
});
