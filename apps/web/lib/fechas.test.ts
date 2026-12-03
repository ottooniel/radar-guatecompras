import { expect, it } from "vitest";
import {
  cargaAtrasada,
  textoActualizado,
  textoMeses,
  textoPublicada,
} from "./fechas";

const ahora = new Date("2026-11-28T12:00:00-06:00");
// ICU puede separar «a. m.» con espacios duros.
const normal = (texto: string) => texto.replace(/\s/gu, " ");

it.each([
  ["2026-11-28T08:12:00-06:00", "Publicada hoy, 8:12 a. m."],
  ["2026-11-27T23:59:00-06:00", "Publicada ayer"],
  ["2026-11-25T18:30:00-06:00", "Publicada el 25 nov"],
])("publicada %s: %s", (iso, texto) => {
  expect(normal(textoPublicada(iso, ahora))).toBe(texto);
});

it("actualizado hoy o datos a otra fecha", () => {
  expect(normal(textoActualizado("2026-11-28T03:30:00-06:00", ahora))).toBe(
    "Actualizado hoy, 28 de noviembre, a las 3:30 a. m.",
  );
  expect(textoActualizado("2026-11-27T22:00:00-06:00", ahora)).toBe(
    "Datos al 27 de noviembre.",
  );
});

it.each([
  ["2026-11-27T03:40:00-06:00", "2026-11-28T05:29:00-06:00", false],
  ["2026-11-27T03:40:00-06:00", "2026-11-28T05:30:00-06:00", true],
  ["2026-11-27T22:00:00-06:00", "2026-11-28T05:30:00-06:00", true],
  ["2026-11-28T00:05:00-06:00", "2026-11-28T23:30:00-06:00", false],
  [null, "2026-11-28T12:00:00-06:00", false],
])("carga %s a las %s: atrasada %s", (carga, hora, esperada) => {
  expect(cargaAtrasada(carga, new Date(hora))).toBe(esperada);
});

it.each<[string[], string]>([
  [
    ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
    "Últimos 5 meses cargados, de julio a noviembre de 2026.",
  ],
  [
    ["2025-12", "2026-01", "2026-02"],
    "Últimos 3 meses cargados, de diciembre de 2025 a febrero de 2026.",
  ],
  [["2026-11"], "Último mes cargado: noviembre de 2026."],
  [[], "Todavía no hay meses cargados."],
])("meses cargados %j", (meses, texto) => {
  expect(textoMeses(meses)).toBe(texto);
});
