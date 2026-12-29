import "server-only";
import {
  histogramaDias,
  leerAnalisis,
  procesosAnalisis,
  resumenAnalisis,
  type ProcesoFila,
  type ResumenAnalisis,
  type Tramo,
} from "@radar-guatecompras/core/analisis";
import {
  leerActualizacion,
  mesesCargados,
} from "@radar-guatecompras/core/consultas";
import {
  buscarAbiertas,
  contarAbiertas,
  obtenerDetalleOportunidad,
  type CompraAbierta,
  type DetalleOportunidad,
  type ResumenParecidas,
} from "@radar-guatecompras/core/oportunidades";
import {
  MODALIDADES,
  MODALIDADES_CHICAS,
  modalidadCorta,
  yaCerro,
} from "@radar-guatecompras/core/modalidades";
import { MINIMO_PARA_MEDIANA } from "@radar-guatecompras/core/estimacion";
import { unstable_cache } from "next/cache";
import { leerAhora } from "./ahora";
import { obtenerPool } from "./db";
import { enSerie, registrarErrorTablero } from "./tablero";

/** Para `revalidateTag` cuando termine una carga. */
export const ETIQUETA_INICIO = "inicio";
export const REVALIDAR_INICIO_S = 10 * 60;
const DIA_S = 24 * 60 * 60;
const DIA_MS = DIA_S * 1000;

export interface CifrasInicio {
  actualizacion: string | null;
  abiertas: number;
  meses: string[];
}

/**
 * Abiertos, última carga y meses (los usan los 404), en caché 10 minutos. La
 * clave es el turno de 10 minutos y no la hora: `revalidate` solo sirve lo
 * viejo mientras recalcula, y tras un rato sin visitas contaba compras que
 * cerraron hace horas.
 */
const cifrasEnCache = unstable_cache(
  // El turno solo cambia la clave de la caché.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async (_turno: number): Promise<CifrasInicio> => {
    const pool = enSerie(obtenerPool());
    const [actualizacion, abiertas, meses] = await Promise.all([
      leerActualizacion(pool),
      contarAbiertas(pool, leerAhora()),
      mesesCargados(pool),
    ]);
    return { actualizacion, abiertas, meses };
  },
  ["inicio-cifras-v7"],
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

/** Un concurso abierto real con sus compras parecidas. */
export interface EjemploInicio {
  compra: CompraAbierta;
  parecidas: ResumenParecidas;
  meses: number;
  /** Unidad de medida de lo que pide el concurso. */
  medida: string | null;
}

/** De cuántas de las más recientes se escoge el ejemplo. */
const PARA_EJEMPLO = 40;
/** Cada detalle es una consulta: a lo más estos antes del respaldo. */
const MAX_DETALLES = 5;

const CHICAS: (string | null)[] = MODALIDADES.filter((m) =>
  MODALIDADES_CHICAS.includes(m.valor),
).map((m) => m.corto);

/** Lo que se sabe sin pedir el detalle. */
function pareceBuenEjemplo(compra: CompraAbierta, ahora: Date): boolean {
  const { parecidas, cierrePublicado } = compra;
  if (cierrePublicado === null || parecidas === null) {
    return false;
  }
  const falta = Date.parse(cierrePublicado) - ahora.getTime();
  return (
    CHICAS.includes(modalidadCorta(compra.modalidad)) &&
    compra.casiIguales === 0 &&
    falta >= 3 * DIA_MS &&
    falta <= 45 * DIA_MS &&
    parecidas.n >= 12 &&
    parecidas.n <= 80 &&
    // Montos casi idénticos: la gráfica sería una sola pila.
    Number(parecidas.p75) >= 1.2 * Number(parecidas.p25)
  );
}

/**
 * El concurso de ejemplo entre `compras`, de la más reciente a la más vieja:
 * primero los que se comparan por la misma descripción. Si ninguno cumple, el
 * más reciente con cierre futuro y parecidas suficientes para una mediana;
 * `null` si tampoco hay.
 */
export async function elegirEjemplo(
  compras: readonly CompraAbierta[],
  ahora: Date,
  detallar: (nog: string) => Promise<DetalleOportunidad | null>,
): Promise<EjemploInicio | null> {
  const buenas = compras.filter((c) => pareceBuenEjemplo(c, ahora));
  const porProducto = (c: CompraAbierta) => c.parecidas?.base === "producto";
  const ejemplo = (
    compra: CompraAbierta,
    { ficha, meses }: DetalleOportunidad,
    parecidas: ResumenParecidas,
  ): EjemploInicio => ({
    compra,
    parecidas,
    meses,
    medida: ficha.items[0]?.unidad ?? null,
  });
  const candidatas = [
    ...buenas.filter(porProducto),
    ...buenas.filter((c) => !porProducto(c)),
  ];
  for (const compra of candidatas.slice(0, MAX_DETALLES)) {
    const detalle = await detallar(compra.nog);
    const parecidas = detalle?.parecidas;
    if (
      parecidas &&
      parecidas.diasEvaluacion.n >= MINIMO_PARA_MEDIANA &&
      parecidas.ofertas.n >= MINIMO_PARA_MEDIANA
    ) {
      return ejemplo(compra, detalle, parecidas);
    }
  }
  const respaldo = compras.find(
    (c) =>
      c.casiIguales === 0 &&
      c.cierrePublicado !== null &&
      !yaCerro(c.cierrePublicado, ahora) &&
      (c.parecidas?.n ?? 0) >= MINIMO_PARA_MEDIANA,
  );
  if (respaldo === undefined) {
    return null;
  }
  const detalle = await detallar(respaldo.nog);
  return detalle?.parecidas
    ? ejemplo(respaldo, detalle, detalle.parecidas)
    : null;
}

/** Lo que solo cambia con una carga: las mismas cifras de /analisis sin filtros. */
export interface CifrasDelDia {
  meses: string[];
  resumen: ResumenAnalisis;
  histograma: { tramo: Tramo; n: number }[];
  /** Los 5 cierres más recientes. */
  procesos: ProcesoFila[];
  ejemplo: EjemploInicio | null;
  /**
   * Las parecidas que da `ver_oportunidad` para el ejemplo: el MCP siempre
   * compara por unidad y rubro.
   */
  parecidasMcp: ResumenParecidas | null;
}

const diaEnCache = unstable_cache(
  // La fecha de la carga solo cambia la clave de la caché.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async (_carga: string): Promise<CifrasDelDia> => {
    // El pool de Vercel tiene una conexión, y una consulta que espera más de
    // 10 s por ella falla: core pide varias a la vez y aquí van en serie.
    const pool = enSerie(obtenerPool());
    const ahora = leerAhora();
    const lectura = leerAnalisis(new URLSearchParams());
    if (!lectura.ok) {
      throw new Error(lectura.error);
    }
    const { filtros } = lectura;
    const { compras } = await buscarAbiertas(pool, {
      pagina: 1,
      limit: PARA_EJEMPLO,
      porProducto: true,
      agrupar: true,
      orden: "recientes",
      ahora,
    });
    const ejemplo = await elegirEjemplo(compras, ahora, (nog) =>
      obtenerDetalleOportunidad(pool, nog, { ahora, porProducto: true }),
    );
    const parecidasMcp =
      ejemplo?.parecidas.base === "producto"
        ? ((
            await obtenerDetalleOportunidad(pool, ejemplo.compra.nog, { ahora })
          )?.parecidas ?? null)
        : (ejemplo?.parecidas ?? null);
    const meses = await mesesCargados(pool);
    const resumen = await resumenAnalisis(pool, filtros);
    const histograma = await histogramaDias(pool, filtros);
    const { filas: procesos } = await procesosAnalisis(pool, filtros, 5);
    return { meses, resumen, histograma, procesos, ejemplo, parecidasMcp };
  },
  ["inicio-cifras-del-dia"],
  { revalidate: DIA_S, tags: [ETIQUETA_INICIO] },
);

/**
 * `carga` es la fecha de la última carga: una nueva cambia la clave. `null` si
 * no se sabe o si la base falla (un error no se guarda): las partes que usan
 * estas cifras no aparecen.
 */
export async function leerCifrasDelDia(
  carga: string | null,
): Promise<CifrasDelDia | null> {
  if (carga === null) {
    return null;
  }
  try {
    const cifras = await diaEnCache(carga);
    const { ejemplo } = cifras;
    // La caché dura un día y el concurso pudo cerrar hace un rato.
    return ejemplo !== null &&
      yaCerro(ejemplo.compra.cierrePublicado, leerAhora())
      ? { ...cifras, ejemplo: null }
      : cifras;
  } catch (error) {
    registrarErrorTablero("Inicio", error);
    return null;
  }
}
