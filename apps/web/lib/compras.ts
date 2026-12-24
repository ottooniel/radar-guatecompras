import { modalidadCorta } from "@radar-guatecompras/core/modalidades";
import type { CompraAbierta } from "@radar-guatecompras/core/oportunidades";
import {
  aDepartamento,
  aNombre,
  conDepartamento,
  modalidadSinArticulo,
  unidadYEntidad,
} from "@radar-guatecompras/core/titulo";
import type { ProcesoFila } from "@radar-guatecompras/core/analisis";
import {
  formatoEntero,
  formatoMontoRedondeado,
} from "@radar-guatecompras/core/formato";
/** El nombre corto, el mismo del filtro de la bandeja. */
export function modalidadDe(compra: Pick<CompraAbierta, "modalidad">): string {
  return (
    modalidadCorta(compra.modalidad) ?? modalidadSinArticulo(compra.modalidad)
  );
}

/** «Arrendamientos…(Art.43 inciso d )» → «… (Art. 43 inciso d)». Solo para leer: el filtro usa el valor publicado. */
export function rotuloModalidad(modalidad: string): string {
  return modalidad
    .replace(/\s*\(\s*/gu, " (")
    .replace(/\s+\)/gu, ")")
    .replace(/\bArt\.\s*(?=\d)/gu, "Art. ");
}

/** «Mismo día» si es 0: es un dato, no un hueco. */
export function textoDias(dias: number): string {
  return dias === 0 ? "Mismo día" : formatoEntero(dias);
}

/**
 * v6.2: la unidad arriba y la entidad abajo, con el departamento si el
 * nombre no lo trae. Sin unidad (o si repite la entidad), una sola línea.
 */
export function quienEnDos(
  compra: Pick<CompraAbierta, "entidad" | "unidad" | "departamento">,
): { arriba: string; abajo: string | null } {
  const entidad = aNombre(compra.entidad);
  const unidad = aNombre(compra.unidad);
  const { arriba, abajo } = unidadYEntidad(compra.unidad, compra.entidad);
  const departamento = aDepartamento(compra.departamento);
  const conLugar = (texto: string) =>
    departamento === "No publicado"
      ? texto
      : conDepartamento(texto, departamento);
  if (entidad === "" && unidad !== "") {
    return { arriba: unidad, abajo: conLugar("Entidad no publicada") };
  }
  if (abajo === null) {
    return { arriba: conLugar(arriba || "Entidad no publicada"), abajo: null };
  }
  // «Municipalidad de Mixco» bajo «DMP Mixco»: el lugar va una vez.
  return {
    arriba,
    abajo:
      conDepartamento(arriba, departamento) === arriba &&
      departamento !== "No publicado"
        ? abajo
        : conLugar(abajo),
  };
}

export function quien(
  compra: Pick<CompraAbierta, "entidad" | "unidad" | "departamento">,
): string {
  const { arriba, abajo } = unidadYEntidad(compra.unidad, compra.entidad);
  const partes = [abajo, arriba].filter((parte) => parte);
  const texto = partes.join(" · ");
  const departamento = aDepartamento(compra.departamento);
  if (departamento === "No publicado") {
    partes.push("Departamento no publicado");
  } else if (conDepartamento(texto, departamento) !== texto) {
    partes.push(departamento);
  }
  return partes.join(" · ");
}

export const redondo = (monto: string) =>
  formatoMontoRedondeado(monto) ?? monto;
/** «Q2,940 a Q12,600», «Una oferta», «todas por Q10,000». */
export function textoRango(fila: ProcesoFila): string {
  const { ofertaMinGtq: min, ofertaMaxGtq: max, ofertasGtq } = fila;
  if (min === null || max === null || ofertasGtq === 0) {
    return "Sin ofertas en quetzales";
  }
  if (ofertasGtq === 1) {
    // v4.2: el monto de esa única oferta ya está en «Adjudicado» o en la ficha.
    return "Una oferta";
  }
  if (redondo(min) === redondo(max)) {
    return `todas por ${redondo(min)}`;
  }
  return `${redondo(min)} a ${redondo(max)}`;
}
