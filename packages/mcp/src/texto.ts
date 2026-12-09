import type {
  Analisis,
  Cercanas,
  Ficha,
  Oportunidad,
  Oportunidades,
  Sugerencias,
} from "./esquemas.js";

export const FUENTE =
  "Datos abiertos de Guatecompras (OCDS, CC BY 4.0). Radar es independiente y no oficial.";

export const CIERRE_VIGENTE =
  "El cierre de ofertas: consúltalo en Guatecompras.";

const NOTA =
  "Adjudicado no es pagado. Radar no lee los PDF de Guatecompras. Los indicadores describen datos publicados; no son una acusación.";

const TOPE_LINEAS = 40;

/** Compras de cada grupo que el texto nombra; el resto va en el resultado estructurado. */
export const COMPRAS_POR_GRUPO_EN_TEXTO = 3;

/** Montos exactos: «Q84,000.00». Un dato que no es un monto se dice con palabras. */
function quetzales(valor: string | null): string {
  if (valor === null || valor.trim() === "") {
    return "monto no publicado";
  }
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(valor.trim());
  if (match === null) {
    return "monto no publicado";
  }
  const entero = match[2] ?? "0";
  const fraccion = (match[3] ?? "").padEnd(2, "0").slice(0, 2);
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${match[1] === "-" ? "-" : ""}Q${conMiles}.${fraccion}`;
}

const MINIMO_MEDIANA = 5;

function nombre(valor: string | null, falta: string): string {
  return valor === null || valor.trim() === "" ? falta : valor;
}

/** La ficha de la API trae el título en mayúsculas. La bandeja ya lo entrega en oración. */
function tituloLegible(valor: string | null): string | null {
  if (valor === null) {
    return null;
  }
  const letras = valor.replace(/[^\p{L}]/gu, "");
  if (letras === "" || letras !== letras.toLocaleUpperCase("es-GT")) {
    return valor;
  }
  const bajo = valor.toLocaleLowerCase("es-GT");
  const frase = bajo.charAt(0).toLocaleUpperCase("es-GT") + bajo.slice(1);
  return frase
    .replace(/\bigss\b/giu, "IGSS")
    .replace(/\bnit\b/giu, "NIT")
    .replace(/\bnog\b/giu, "NOG")
    .replace(/\blce\b/giu, "LCE");
}

/** «La mitad, entre X y Y», o «La mitad, X» si las dos puntas son iguales. */
export function mitad(desde: string, hasta: string): string {
  return desde === hasta
    ? `La mitad, ${desde}`
    : `La mitad, entre ${desde} y ${hasta}`;
}

/** «De X a Y», o «Todas por X» si el mínimo y el máximo son iguales. */
export function extremos(desde: string, hasta: string): string {
  return desde === hasta ? `Todas por ${desde}` : `De ${desde} a ${hasta}`;
}

function linea(
  nog: string,
  titulo: string | null,
  entidad: string | null,
  url: string,
): string {
  return `NOG ${nog} · ${nombre(tituloLegible(titulo), "Título no publicado")} · ${nombre(entidad, "Entidad no publicada")}\n${url}`;
}

function dias(n: number): string {
  const redondo = Math.round(n);
  return redondo === 1 ? "1 día" : `${redondo} días`;
}

function compras(n: number): string {
  return n === 1 ? "1 compra" : `${n} compras`;
}

function procesos(n: number): string {
  return n === 1 ? "1 proceso adjudicado" : `${n} procesos adjudicados`;
}

type Plazo = {
  n: number;
  mediana: unknown;
  p25: unknown;
  p75: unknown;
  minimo: number;
  maximo: number;
};

function numero(valor: unknown): number | null {
  return typeof valor === "number" ? valor : null;
}

function textoMonto(valor: unknown): string | null {
  return typeof valor === "string" ? valor : null;
}

function frasePlazo(plazo: Plazo | null): string {
  if (plazo === null || plazo.n <= 0) {
    return "Plazo habitual: sin datos suficientes.";
  }
  const mediana = numero(plazo.mediana);
  if (plazo.n < MINIMO_MEDIANA || mediana === null) {
    const rango =
      plazo.minimo === plazo.maximo
        ? dias(plazo.minimo)
        : `de ${Math.round(plazo.minimo)} a ${dias(plazo.maximo)}`;
    return `Plazo habitual: ${rango} en ${compras(plazo.n)}. Pocas para una mediana.`;
  }
  const desde = numero(plazo.p25) ?? mediana;
  const hasta = numero(plazo.p75) ?? mediana;
  return `Plazo habitual: ${dias(mediana)} (mediana). ${mitad(dias(desde), dias(hasta))}. Estimado con ${compras(plazo.n)}.`;
}

type ParecidasLista = {
  n: number;
  mediana: unknown;
  p25: unknown;
  p75: unknown;
  minimo: unknown;
  maximo: unknown;
};

function fraseParecidas(parecidas: ParecidasLista | null): string {
  if (parecidas === null) {
    return "Compras parecidas: sin datos suficientes.";
  }
  if (parecidas.n <= 0) {
    return "Compras parecidas: ninguna en los meses cargados.";
  }
  const mediana = textoMonto(parecidas.mediana);
  if (parecidas.n < MINIMO_MEDIANA || mediana === null) {
    const minimo = textoMonto(parecidas.minimo);
    const maximo = textoMonto(parecidas.maximo);
    const montos =
      minimo === null || maximo === null
        ? "Montos no publicados"
        : extremos(quetzales(minimo), quetzales(maximo));
    return `Compras parecidas: ${compras(parecidas.n)}. ${montos}. Pocas para una mediana.`;
  }
  return `Compras parecidas: ${compras(parecidas.n)}. Mediana ${quetzales(mediana)}. ${mitad(quetzales(textoMonto(parecidas.p25)), quetzales(textoMonto(parecidas.p75)))}.`;
}

type Cifra = {
  n: number;
  mediana: unknown;
  p25: unknown;
  p75: unknown;
};

function fraseMediana(
  etiqueta: string,
  cifra: Cifra,
  formato: (valor: number) => string,
): string {
  const mediana = numero(cifra.mediana);
  if (cifra.n <= 0 || mediana === null) {
    return `${etiqueta}: sin datos suficientes para una mediana.`;
  }
  const desde = numero(cifra.p25) ?? mediana;
  const hasta = numero(cifra.p75) ?? mediana;
  return `${etiqueta}: ${formato(mediana)} (mediana). ${mitad(formato(desde), formato(hasta))}.`;
}

function guatecompras(nog: string): string {
  return `https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=${encodeURIComponent(nog)}`;
}

/** Las notas y la fuente siempre van, aunque la lista se corte. */
function cerrar(lineas: string[], notas: string[] = []): string {
  const visibles = lineas.slice(0, TOPE_LINEAS);
  if (lineas.length > TOPE_LINEAS) {
    visibles.push(
      `Hay ${lineas.length - TOPE_LINEAS} líneas más en el resultado estructurado.`,
    );
  }
  return [...visibles, ...notas, FUENTE].join("\n");
}

export function textoOportunidades(datos: Oportunidades): string {
  const lineas = datos.compras.map((compra) =>
    [
      linea(compra.nog, compra.titulo, compra.entidad, compra.url_radar),
      frasePlazo(compra.plazo),
      fraseParecidas(compra.parecidas),
    ].join("\n"),
  );
  if (datos.aviso !== null) {
    lineas.unshift(datos.aviso);
  }
  if (datos.compras.length === 0) {
    lineas.push("No hay compras abiertas para esa búsqueda.");
  }
  return cerrar(lineas, [CIERRE_VIGENTE]);
}

export function textoOportunidad(datos: Oportunidad): string {
  const lineas = [
    linea(datos.nog, datos.titulo, datos.entidad, datos.url_radar),
    frasePlazo(datos.plazo),
  ];
  const parecidas = datos.parecidas;
  if (parecidas === null || parecidas.n <= 0) {
    lineas.push("Compras parecidas: ninguna en los meses cargados.");
  } else {
    lineas.push(
      fraseParecidas(
        parecidas.montos.n > 0
          ? {
              n: parecidas.n,
              mediana: parecidas.montos.mediana,
              p25: parecidas.montos.p25,
              p75: parecidas.montos.p75,
              minimo: parecidas.montos.minimo,
              maximo: parecidas.montos.maximo,
            }
          : {
              n: parecidas.n,
              mediana: null,
              p25: null,
              p75: null,
              minimo: null,
              maximo: null,
            },
      ),
    );
    lineas.push(
      fraseMediana("Ofertas en las parecidas", parecidas.ofertas, (valor) =>
        valor === 1 ? "1 oferta" : `${Math.round(valor)} ofertas`,
      ),
    );
    lineas.push(
      fraseMediana(
        "Días en evaluación de las parecidas",
        parecidas.dias_evaluacion,
        dias,
      ),
    );
    for (const compra of parecidas.compras) {
      lineas.push(
        [
          linea(compra.nog, compra.titulo, datos.entidad, compra.url_radar),
          `Adjudicado ${quetzales(compra.monto_gtq)}. ${compra.dias_evaluacion === null ? "Días en evaluación: no se publicaron." : `Días en evaluación: ${dias(compra.dias_evaluacion)}.`} ${compra.ofertas === null ? "Ofertas: no se publicaron." : `Ofertas: ${compra.ofertas === 1 ? "1" : compra.ofertas}.`}`,
        ].join("\n"),
      );
    }
  }
  return cerrar(lineas, [CIERRE_VIGENTE]);
}

export function textoAnalisis(datos: Analisis): string {
  const sinFilas =
    (datos.procesos?.length ?? 0) === 0 && (datos.grupos?.length ?? 0) === 0;
  const lineas: string[] = [];
  if (datos.aviso !== null) {
    lineas.push(datos.aviso);
  }
  if (datos.resumen.n === 0) {
    lineas.push("No hay procesos adjudicados para esos filtros.");
  } else if (sinFilas) {
    lineas.push("Esta página no trae filas.");
  } else {
    lineas.push(`${procesos(datos.resumen.n)}.`);
  }
  lineas.push(
    fraseMediana("Días de cierre a adjudicación", datos.resumen.dias, dias),
    fraseMediana("Ofertas", datos.resumen.ofertas, (valor) =>
      Math.round(valor) === 1 ? "1 oferta" : `${Math.round(valor)} ofertas`,
    ),
    fraseMediana("Monto adjudicado", datos.resumen.monto, (valor) =>
      quetzales(String(valor)),
    ),
  );
  if (datos.procesos !== undefined) {
    for (const proceso of datos.procesos) {
      lineas.push(
        [
          linea(
            proceso.nog,
            proceso.titulo,
            proceso.entidad,
            proceso.url_radar,
          ),
          `Días en evaluación: ${dias(proceso.dias_evaluacion)}. ${proceso.ofertas === null ? "Ofertas: no se publicaron." : `Ofertas: ${proceso.ofertas === 1 ? "1" : proceso.ofertas}.`} Adjudicado: ${quetzales(proceso.monto_gtq)}.`,
        ].join("\n"),
      );
    }
  }
  if (datos.grupos !== undefined) {
    for (const grupo of datos.grupos) {
      const partes = [
        `${grupo.clave} · ${nombre(grupo.nombre, "Nombre no publicado")} · ${compras(grupo.n)}.`,
        grupo.monto === null
          ? "Monto: no se publicó."
          : `Monto: ${quetzales(grupo.monto)}.`,
      ];
      if (grupo.dias !== null) {
        partes.push(`Días: ${dias(grupo.dias)} (mediana).`);
      }
      if (grupo.ofertas_presentadas !== null) {
        partes.push(
          `Ofertas presentadas: ${grupo.ofertas_presentadas === 1 ? "1" : grupo.ofertas_presentadas}.`,
        );
      }
      lineas.push(partes.join(" "));
    }
    lineas.push("Para citar cada NOG, pide la pestaña procesos.");
  }
  return cerrar(lineas, [datos.nota]);
}

export function textoFicha(datos: Ficha, origen: string): string {
  const lineas = [
    linea(
      datos.nog,
      datos.titulo,
      tituloLegible(datos.comprador.nombre),
      `${origen}/analisis/proceso/${datos.nog}`,
    ),
    guatecompras(datos.nog),
    datos.n_ofertas === null || datos.n_ofertas <= 0
      ? "Ofertas: no se publicaron."
      : `Ofertas: ${datos.n_ofertas === 1 ? "1" : datos.n_ofertas}. Más baja ${quetzales(datos.oferta_min_gtq)}. Más alta ${quetzales(datos.oferta_max_gtq)}.`,
    datos.dias_evaluacion === null
      ? "Días en evaluación: no se publicaron."
      : `Días en evaluación: ${dias(datos.dias_evaluacion)}.`,
  ];
  for (const adjudicacion of datos.adjudicaciones) {
    lineas.push(
      `Adjudicación · ${nombre(tituloLegible(adjudicacion.proveedor), "Proveedor no publicado")} · ${quetzales(adjudicacion.monto_gtq)}`,
    );
  }
  if (datos.adjudicaciones.length === 0) {
    lineas.push("Sin adjudicaciones publicadas.");
  }
  const notas =
    datos.cierre_estado === "vigente" || datos.estado === "Vigente"
      ? [CIERRE_VIGENTE]
      : [];
  return cerrar(lineas, notas);
}

export function textoCercanas(datos: Cercanas, origen: string): string {
  const lineas: string[] = [];
  if (datos.aviso) {
    lineas.push(datos.aviso);
  }
  for (const grupo of datos.grupos) {
    lineas.push(
      [
        `${grupo.id} · ${nombre(tituloLegible(grupo.proveedor.nombre), "Proveedor no publicado")} · ${compras(grupo.n)}.`,
        `Suma ${quetzales(grupo.sumaGtq)}. Mediana ${quetzales(grupo.medianaGtq)}. ${extremos(quetzales(grupo.minimoGtq), quetzales(grupo.maximoGtq))}.`,
      ].join(" "),
    );
    for (const compra of grupo.compras.slice(0, COMPRAS_POR_GRUPO_EN_TEXTO)) {
      lineas.push(
        [
          linea(
            compra.nog,
            compra.titulo,
            tituloLegible(grupo.entidad.nombre),
            `${origen}/analisis/proceso/${compra.nog}`,
          ),
          `Adjudicado ${quetzales(compra.montoGtq)}.`,
        ].join("\n"),
      );
    }
    const ocultas = grupo.compras.length - COMPRAS_POR_GRUPO_EN_TEXTO;
    if (ocultas > 0) {
      lineas.push(
        `Se nombran ${COMPRAS_POR_GRUPO_EN_TEXTO} de ${grupo.compras.length} compras de este grupo; las otras ${ocultas} están en el resultado estructurado.`,
      );
    }
  }
  if (lineas.length === 0) {
    lineas.push("Sin grupos de compras cercanas para esos filtros.");
  }
  return cerrar(lineas, [NOTA]);
}

export function textoSugerencias(datos: Sugerencias, q: string): string {
  const lineas = datos.sugerencias.map(
    (sugerencia) => `${sugerencia.valor} · ${sugerencia.nombre}`,
  );
  if (lineas.length === 0) {
    lineas.push(`Sin coincidencias para «${q}».`);
  }
  lineas.push(
    "Usa el valor en los filtros de entidad, unidad o proveedor. No es un NOG.",
  );
  return cerrar(lineas);
}
