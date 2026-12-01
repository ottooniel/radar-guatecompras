import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { esModalidadAbierta } from "./modalidades";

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
