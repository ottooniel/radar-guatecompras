/**
 * Compras cercanas: compras directas de una misma unidad al mismo proveedor
 * (y del mismo producto, si el título trae código IGSS), cada una por debajo
 * del límite de compra directa, que juntas lo pasan en pocos días. Es el
 * patrón que los analistas buscan a mano con tablas dinámicas. Es un
 * indicador, no una acusación: puede haber razones legales (pedidos de
 * distintos servicios, emergencias, contratos abiertos).
 *
 * La carga (packages/etl/src/derivar.ts, recalcularComprasCercanas) arma los
 * grupos y los guarda en `compras_cercanas` (0011); aquí solo se consultan.
 */

/**
 * Límite de la compra directa (artículo 43, inciso b, de la Ley de
 * Contrataciones del Estado, Decreto 57-92, reformado por el Decreto 9-2015):
 * Q90,000. No se pudo leer el texto oficial vigente (guatecompras.gt,
 * minfin.gob.gt y congreso.gob.gt rechazan la descarga automática); el monto
 * coincide con el umbral que ya usa el indicador de la ficha (formato.ts) y
 * con la prensa (Prensa Libre). Una compra entra si vale menos que esto (y al menos MINIMO_COMPRA_GTQ); el
 * grupo, si su suma pasa de esto.
 */
export const LIMITE_COMPRA_DIRECTA_GTQ = 90_000;

/**
 * Monto mínimo de una compra para entrar. Sin él, con 5 meses (jul a nov
 * 2026), el «mismo día» marcaba el 51 % de todas las compras directas
 * adjudicadas (el 58 % de las del IGSS) y el indicador dejaba de servir;
 * desde Q80,000 marca el 24 % (medición en el PR de
 * feat/analisis-compras-cercanas). Es el corte que el analista ya usaba en
 * sus tablas dinámicas: compras cerca del límite.
 */
export const MINIMO_COMPRA_GTQ = 80_000;

/**
 * Días máximos entre una compra y la anterior del mismo grupo: 0 (mismo día,
 * por omisión en la web) y 7. Con la regla en cadena, un grupo de 7 días
 * puede durar más de una semana si las compras no dejan huecos de 8 días.
 */
export const VENTANAS = [0, 7] as const;
export type Ventana = (typeof VENTANAS)[number];
