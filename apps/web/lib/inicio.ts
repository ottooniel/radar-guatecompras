import "server-only";
import {
  leerActualizacion,
  mesesCargados,
} from "@radar-guatecompras/core/consultas";
import {
  buscarAbiertas,
  type CompraAbierta,
} from "@radar-guatecompras/core/oportunidades";
import { MINIMO_PARA_MEDIANA } from "@radar-guatecompras/core/estimacion";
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
  /** v6.2: los nuevos desde ayer a las 7:00 a. m. (o, si no hay, los más recientes). */
  recientes: CompraAbierta[];
  /** Hay nuevos: `recientes` son los de ayer. */
  hayNuevos: boolean;
  /** Un concurso abierto con 5 o más compras parecidas, para el ejemplo. */
  ejemplo: CompraAbierta | null;
}

const RECIENTES = 4;

/**
 * Cifras de Inicio, en caché 10 minutos. Sin argumentos: `ahora` se lee
 * dentro, así la clave no cambia con cada pedido. El conteo puede quedar
 * hasta 10 minutos atrás.
 */
const cifrasEnCache = unstable_cache(
  async (): Promise<CifrasInicio> => {
    const pool = obtenerPool();
    const ahora = leerAhora();
    const [actualizacion, todas, nuevas, meses] = await Promise.all([
      leerActualizacion(pool),
      // Los más recientes traen también el ejemplo con parecidas.
      buscarAbiertas(pool, {
        pagina: 1,
        limit: 40,
        agrupar: true,
        orden: "recientes",
        ahora,
      }),
      buscarAbiertas(pool, {
        pagina: 1,
        limit: RECIENTES,
        agrupar: true,
        soloNuevas: true,
        orden: "recientes",
        ahora,
      }),
      mesesCargados(pool),
    ]);
    const hayNuevos = nuevas.compras.length > 0;
    return {
      actualizacion,
      abiertas: todas.total,
      meses,
      recientes: hayNuevos ? nuevas.compras : todas.compras.slice(0, RECIENTES),
      hayNuevos,
      ejemplo:
        todas.compras.find(
          (c) =>
            c.casiIguales === 0 && (c.parecidas?.n ?? 0) >= MINIMO_PARA_MEDIANA,
        ) ?? null,
    };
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
