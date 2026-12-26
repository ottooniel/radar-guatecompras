import "server-only";
import {
  opcionesDeBandeja,
  type Opcion,
} from "@radar-guatecompras/core/analisis";
import { aNombre } from "@radar-guatecompras/core/titulo";
import { obtenerPool } from "./db";

/** Los rubros y las unidades elegidas, con su nombre, para los formularios. */
export async function opcionesDeAlerta(
  elegidas: readonly string[],
): Promise<{ rubros: string[]; unidades: Opcion[] }> {
  const { rubros, unidades } = await opcionesDeBandeja(obtenerPool(), elegidas);
  return {
    rubros,
    unidades: unidades.map(({ valor, nombre }) => ({
      valor,
      // Sin nombre llega el código, que se muestra tal cual.
      nombre: nombre === valor ? valor : aNombre(nombre) || valor,
    })),
  };
}

/** Como en la bandeja, se evalúa cada frase entera con el diccionario de búsqueda. */
export async function palabrasBuscables(
  palabras: readonly string[],
): Promise<string[]> {
  if (palabras.length === 0) return [];
  const { rows } = await obtenerPool().query<{ palabra: string }>(
    `SELECT palabra
       FROM unnest($1::text[]) WITH ORDINALITY AS p(palabra, orden)
      WHERE numnode(plainto_tsquery('spanish', unaccent(palabra))) > 0
      ORDER BY orden`,
    [palabras],
  );
  return rows.map(({ palabra }) => palabra);
}
