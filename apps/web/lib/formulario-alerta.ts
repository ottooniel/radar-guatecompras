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
async function consultasBuscables(
  palabras: readonly string[],
): Promise<{ palabra: string; consulta: string }[]> {
  if (palabras.length === 0) return [];
  const { rows } = await obtenerPool().query<{
    palabra: string;
    consulta: string;
  }>(
    `SELECT palabra, plainto_tsquery('spanish', unaccent(palabra))::text AS consulta
       FROM unnest($1::text[]) WITH ORDINALITY AS p(palabra, orden)
      ORDER BY orden`,
    [palabras],
  );
  return rows.filter(({ consulta }) => consulta !== "");
}

export async function palabrasBuscables(
  palabras: readonly string[],
): Promise<string[]> {
  return (await consultasBuscables(palabras)).map(({ palabra }) => palabra);
}

/** Solo se amplía si algún término traería algo que ninguna frase trae ya. */
export async function consultaAmpliada(
  frases: readonly string[],
): Promise<string | null> {
  const grupos = frases.map((frase) => frase.split(" "));
  if (!grupos.some((grupo) => grupo.length > 1)) return null;
  const filas = await consultasBuscables([...new Set(grupos.flat())]);
  // Un término puede pedir varios lexemas: «5,000» es «5» y «000».
  const lexemas = new Map(
    filas.map(({ palabra, consulta }) => [palabra, consulta.split(" & ")]),
  );
  const pedidos = grupos
    .map((grupo) => grupo.flatMap((palabra) => lexemas.get(palabra) ?? []))
    .filter((pedido) => pedido.length > 0);
  const yaEsta = (termino: string[]) =>
    pedidos.some((pedido) => pedido.every((l) => termino.includes(l)));
  if ([...lexemas.values()].every(yaEsta)) return null;
  const unicas = new Map<string, string>();
  for (const { palabra, consulta } of filas) {
    if (!unicas.has(consulta)) unicas.set(consulta, palabra);
  }
  const q = [...unicas.values()].join(", ");
  return q.length <= 200 ? q : null;
}
