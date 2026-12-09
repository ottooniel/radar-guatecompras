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

function nombre(valor: string | null, falta: string): string {
  return valor === null || valor.trim() === "" ? falta : valor;
}

function linea(
  nog: string,
  titulo: string | null,
  entidad: string | null,
  url: string,
): string {
  return `NOG ${nog} · ${nombre(titulo, "Título no publicado")} · ${nombre(entidad, "Entidad no publicada")}\n${url}`;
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
    linea(compra.nog, compra.titulo, compra.entidad, compra.url_radar),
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
  ];
  const parecidas = datos.parecidas;
  if (parecidas !== null) {
    for (const compra of parecidas.compras) {
      lineas.push(
        linea(compra.nog, compra.titulo, datos.entidad, compra.url_radar),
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
    lineas.push(`${datos.resumen.n} procesos adjudicados.`);
  }
  if (datos.procesos !== undefined) {
    for (const proceso of datos.procesos) {
      lineas.push(
        linea(proceso.nog, proceso.titulo, proceso.entidad, proceso.url_radar),
      );
    }
  }
  if (datos.grupos !== undefined) {
    for (const grupo of datos.grupos) {
      lineas.push(
        `${grupo.clave} · ${nombre(grupo.nombre, "Nombre no publicado")} · ${grupo.n} compras`,
      );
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
      datos.comprador.nombre,
      `${origen}/analisis/proceso/${datos.nog}`,
    ),
    guatecompras(datos.nog),
  ];
  for (const adjudicacion of datos.adjudicaciones) {
    lineas.push(
      `Adjudicación · ${nombre(adjudicacion.proveedor, "Proveedor no publicado")} · ${quetzales(adjudicacion.monto_gtq)}`,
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
      `${grupo.id} · ${nombre(grupo.proveedor.nombre, "Proveedor no publicado")} · ${grupo.n} compras`,
    );
    for (const compra of grupo.compras) {
      lineas.push(
        linea(
          compra.nog,
          compra.titulo,
          grupo.entidad.nombre,
          `${origen}/analisis/proceso/${compra.nog}`,
        ),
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
