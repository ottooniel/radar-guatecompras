import "server-only";
import {
  leerActualizacion,
  mesesCargados,
} from "@radar-guatecompras/core/consultas";
import { contarAbiertas } from "@radar-guatecompras/core/oportunidades";
import { unstable_cache } from "next/cache";
import { leerAhora } from "./ahora";
import { obtenerPool } from "./db";

/** Para `revalidateTag` cuando termine una carga. */
export const ETIQUETA_INICIO = "inicio";
export const REVALIDAR_INICIO_S = 10 * 60;

export interface CifrasInicio {
  actualizacion: string | null;
  abiertas: number;
  meses: string[];
}

/**
 * Cifras de Inicio, en caché 10 minutos. Sin argumentos: `ahora` se lee
 * dentro, así la clave no cambia con cada pedido. El conteo puede quedar
 * hasta 10 minutos atrás.
 */
const cifrasEnCache = unstable_cache(
  async (): Promise<CifrasInicio> => {
    const pool = obtenerPool();
    const [actualizacion, abiertas, meses] = await Promise.all([
      leerActualizacion(pool),
      contarAbiertas(pool, leerAhora()),
      mesesCargados(pool),
    ]);
    return { actualizacion, abiertas, meses };
  },
  ["inicio-cifras"],
  { revalidate: REVALIDAR_INICIO_S, tags: [ETIQUETA_INICIO] },
);

/** `null` si la base no responde: Inicio se muestra sin cifras. */
export async function leerCifrasInicio(): Promise<CifrasInicio | null> {
  try {
    return await cifrasEnCache();
  } catch {
    return null;
  }
}
