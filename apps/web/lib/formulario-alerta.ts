import "server-only";
import {
  opcionesAnalisis,
  type Opcion,
} from "@radar-guatecompras/core/analisis";
import { aTitulo } from "@radar-guatecompras/core/titulo";
import { obtenerPool } from "./db";

/** Rubros y unidades para los formularios (en caché 10 minutos). */
export async function opcionesDeAlerta(): Promise<{
  rubros: string[];
  unidades: (valores: readonly string[]) => Opcion[];
}> {
  const opciones = await opcionesAnalisis(obtenerPool());
  const nombres = new Map(opciones.unidades.map((u) => [u.valor, u.nombre]));
  return {
    rubros: opciones.rubros,
    unidades: (valores) =>
      valores.map((valor) => ({
        valor,
        nombre: aTitulo(nombres.get(valor)) || valor,
      })),
  };
}
