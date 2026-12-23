import "server-only";
import {
  leerActualizacion,
  mesesCargados,
} from "@radar-guatecompras/core/consultas";
import {
  buscarAbiertas,
  type CompraAbierta,
} from "@radar-guatecompras/core/oportunidades";
import {
  MODALIDADES_CHICAS,
  patronesDe,
} from "@radar-guatecompras/core/modalidades";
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
  /**
   * v6.2: los nuevos desde ayer a las 7:00 a. m. (o, si no hay, los más
   * recientes). Solo compras directas y cotizaciones.
   */
  recientes: CompraAbierta[];
  /** Hay nuevos: `recientes` son los de ayer. */
  hayNuevos: boolean;
  /** Un concurso abierto con 5 o más compras parecidas, para el ejemplo. */
  ejemplo: CompraAbierta | null;
}

const RECIENTES = 4;

/**
 * Cifras de Inicio, en caché 10 minutos. La clave es el turno de 10 minutos y
 * no la hora: `revalidate` solo sirve lo viejo mientras recalcula, y tras un
 * rato sin visitas mostraba compras que cerraron hace horas.
 */
const cifrasEnCache = unstable_cache(
  // El turno solo cambia la clave de la caché.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async (_turno: number): Promise<CifrasInicio> => {
    const pool = obtenerPool();
    const ahora = leerAhora();
    const recientes = {
      modalidades: patronesDe(MODALIDADES_CHICAS),
      pagina: 1,
      limit: RECIENTES,
      agrupar: true,
      orden: "recientes",
      ahora,
    } as const;
    const [actualizacion, todas, ultimas, nuevas, meses] = await Promise.all([
      leerActualizacion(pool),
      // El total y el ejemplo con parecidas, de cualquier modalidad.
      buscarAbiertas(pool, {
        pagina: 1,
        limit: 40,
        porProducto: true,
        agrupar: true,
        orden: "recientes",
        ahora,
      }),
      buscarAbiertas(pool, recientes),
      buscarAbiertas(pool, { ...recientes, soloNuevas: true }),
      mesesCargados(pool),
    ]);
    const hayNuevos = nuevas.compras.length > 0;
    return {
      actualizacion,
      abiertas: todas.total,
      meses,
      recientes: hayNuevos ? nuevas.compras : ultimas.compras,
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
    return await cifrasEnCache(
      Math.floor(leerAhora().getTime() / (REVALIDAR_INICIO_S * 1000)),
    );
  } catch {
    return null;
  }
}
