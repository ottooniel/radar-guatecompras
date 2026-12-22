/**
 * Modalidades con plazo de presentación de ofertas, como patrones ILIKE. Es la
 * única lista: el ETL la usa para deducir el cierre y la web para explicar por
 * qué falta. En las demás (casos de excepción, convenios, ausencia de oferta)
 * la mitad de las adjudicaciones sale antes de la «versión tras la última
 * oferta», así que la regla del cierre no aplica.
 */
export const MODALIDADES_ABIERTAS = [
  "%Oferta Electrónica (Art. 43 LCE Inciso b)%",
  "Cotización%",
  "%Licitación%",
  "%Subasta%",
] as const;

/**
 * El único mapa de cada modalidad abierta: valor en la URL (estable: hay
 * enlaces guardados), nombre, nombre corto y patrón.
 */
export const MODALIDADES = [
  {
    valor: "compra-directa",
    nombre: "Compra directa con oferta electrónica",
    corto: "Compra directa",
    patron: MODALIDADES_ABIERTAS[0],
  },
  {
    valor: "cotizacion",
    nombre: "Cotización",
    corto: "Cotización",
    patron: MODALIDADES_ABIERTAS[1],
  },
  {
    valor: "licitacion",
    nombre: "Licitación pública",
    corto: "Licitación",
    patron: MODALIDADES_ABIERTAS[2],
  },
  {
    valor: "subasta",
    nombre: "Subasta electrónica inversa",
    corto: "Subasta",
    patron: MODALIDADES_ABIERTAS[3],
  },
] as const;

export type ValorModalidad = (typeof MODALIDADES)[number]["valor"];

export const VALORES_MODALIDAD = MODALIDADES.map((m) => m.valor);

/** Las que suele atender una empresa chica: Inicio y una alerta nueva. */
export const MODALIDADES_CHICAS: readonly ValorModalidad[] = [
  "compra-directa",
  "cotizacion",
];

/** Patrones de los valores de la URL. Vacío = todas, como en la base. */
export function patronesDe(valores: readonly ValorModalidad[]) {
  return MODALIDADES.filter((m) => valores.includes(m.valor)).map(
    (m) => m.patron,
  );
}

/** Lo contrario de `patronesDe`: lo guardado en una alerta, a valores. */
export function valoresDe(patrones: readonly string[]): ValorModalidad[] {
  return MODALIDADES.filter((m) => patrones.includes(m.patron)).map(
    (m) => m.valor,
  );
}

/**
 * Si una alerta con estas modalidades trae compras directas. Vacío (o solo
 * patrones que ya no existen) es «todas», así que sí.
 */
export function incluyeCompraDirecta(patrones: readonly string[]): boolean {
  const valores = valoresDe(patrones);
  return valores.length === 0 || valores.includes("compra-directa");
}

// Solo traduce %, el único comodín que usan los patrones de arriba.
const EXPRESIONES = MODALIDADES_ABIERTAS.map((patron) => {
  const partes = patron
    .split("%")
    .map((parte) => parte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${partes.join(".*")}$`, "isu");
});

/** «Compra directa», «Cotización»; `null` si no es una modalidad abierta. */
export function modalidadCorta(texto: string | null): string | null {
  const i = texto === null ? -1 : EXPRESIONES.findIndex((e) => e.test(texto));
  return MODALIDADES[i]?.corto ?? null;
}

/** Lo mismo que `texto ILIKE ANY (MODALIDADES_ABIERTAS)`, sin ir a la base. */
export function esModalidadAbierta(texto: string | null): boolean {
  return (
    texto !== null && EXPRESIONES.some((expresion) => expresion.test(texto))
  );
}

/**
 * Guatecompras deja «Vigente» compras de hace meses en las que ya no se puede
 * ofertar, y la carga diaria solo refresca los últimos meses. Si no publica su
 * cierre (cierre.ts), una compra abierta debe haberse publicado en estos días contados hacia atrás desde
 * `ahora` (el día exacto entra). Sin fecha de publicación no entra.
 */
export const DIAS_PUBLICACION_ABIERTA = 60;

const DIA_MS = 24 * 60 * 60 * 1000;

/** Lo mismo que el corte de `buscarAbiertas` (oportunidades.ts), sin ir a la base. */
export function publicadaReciente(
  fechaPublicacion: string | null,
  ahora: Date,
): boolean {
  if (fechaPublicacion === null) {
    return false;
  }
  return (
    new Date(fechaPublicacion).getTime() >=
    ahora.getTime() - DIAS_PUBLICACION_ABIERTA * DIA_MS
  );
}

/** Lo contrario de SIN_CERRAR (cierre.ts), sin ir a la base. */
export function yaCerro(cierrePublicado: string | null, ahora: Date): boolean {
  return (
    cierrePublicado !== null &&
    new Date(cierrePublicado).getTime() <= ahora.getTime()
  );
}

/**
 * Compra abierta: lo mismo que pide la bandeja (`buscarAbiertas`), sin ir a la
 * base. Vigente, NOG (nunca NPG), de modalidad con plazo de ofertas,
 * con su cierre publicado (cierre.ts) por delante; si no lo publica, publicada en
 * los últimos DIAS_PUBLICACION_ABIERTA días.
 */
export function esCompraAbierta(
  ficha: {
    estado: string | null;
    tipoNumero: string | null;
    modalidad: string | null;
    fechaPublicacion: string | null;
    cierrePublicado: string | null;
  },
  ahora: Date,
): boolean {
  return (
    ficha.estado === "Vigente" &&
    ficha.tipoNumero === "NOG" &&
    esModalidadAbierta(ficha.modalidad) &&
    (ficha.cierrePublicado === null
      ? publicadaReciente(ficha.fechaPublicacion, ahora)
      : !yaCerro(ficha.cierrePublicado, ahora))
  );
}

/**
 * Compra directa con oferta electrónica (artículo 43, inciso b, de la Ley de
 * Contrataciones del Estado), tal como la escribe Guatecompras. Es la
 * modalidad de «Compras cercanas» (compras-cercanas.ts).
 */
export const MODALIDAD_COMPRA_DIRECTA =
  "Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)";

/**
 * Límite de la compra directa con oferta electrónica: más de Q25,000 y hasta
 * Q90,000 (artículo 43, inciso b, de la Ley de Contrataciones del Estado,
 * Decreto 57-92). De ahí y hasta Q900,000 es cotización (artículo 38). Fuente:
 * la ley compilada que publica Guatecompras. En noviembre de 2026 se discutía
 * la iniciativa 6688, que subiría los montos; al 21 dic 2026 no encontramos
 * que esté aprobada. Una compra entra si vale menos que esto (y al
 * menos MINIMO_COMPRA_GTQ); el grupo, si su suma pasa de esto.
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
 * «Compras cercanas»: días máximos entre una compra y la anterior del grupo.
 * 0 (mismo día) es lo de siempre; 7 en la URL con ventana=7.
 */
export const VENTANAS = [0, 7] as const;
