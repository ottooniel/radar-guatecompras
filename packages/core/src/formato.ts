/** Un valor de la URL repetido en un mensaje: a lo más 40 caracteres y «…». */
export function recortar(valor: string, max = 40): string {
  const letras = Array.from(valor);
  return letras.length > max ? `${letras.slice(0, max).join("")}…` : valor;
}

/** Desde aquí un monto queda «cerca» del límite de compra directa. */
export const UMBRAL_MIN_GTQ = 85_000;
const UMBRAL_MIN_CENTAVOS = BigInt(UMBRAL_MIN_GTQ) * 100n;
const UMBRAL_MAX_CENTAVOS = 9_000_000n;

export function centavos(valor: string): bigint | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(valor.trim());
  if (match === null) {
    return null;
  }
  const entero = match[2] ?? "0";
  const fraccion = (match[3] ?? "").padEnd(3, "0");
  const base = BigInt(entero) * 100n + BigInt(fraccion.slice(0, 2));
  const redondeo = (fraccion[2] ?? "0") >= "5" ? 1n : 0n;
  const total = base + redondeo;
  return match[1] === "-" ? -total : total;
}

export function enUmbral(valor: string): boolean {
  const monto = centavos(valor);
  if (monto === null) {
    return false;
  }
  return monto >= UMBRAL_MIN_CENTAVOS && monto <= UMBRAL_MAX_CENTAVOS;
}

export function formatoMonto(valor: string | null): string | null {
  if (valor === null) {
    return null;
  }
  const monto = centavos(valor);
  if (monto === null) {
    return null;
  }
  const negativo = monto < 0n;
  const absoluto = negativo ? -monto : monto;
  const entero = (absoluto / 100n).toString();
  const fraccion = (absoluto % 100n).toString().padStart(2, "0");
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negativo ? "-" : ""}Q${conMiles}.${fraccion}`;
}

/** Para estimaciones: «Q78,826», sin centavos. Los montos exactos los llevan. */
export function formatoMontoRedondeado(valor: string | null): string | null {
  const monto = valor === null ? null : centavos(valor);
  if (monto === null) {
    return null;
  }
  const quetzales = (monto + (monto < 0n ? -50n : 50n)) / 100n;
  return formatoMonto(quetzales.toString())?.replace(/\.00$/, "") ?? null;
}

/** Conteos y días: «1,412», con coma de miles como los montos. */
export function formatoEntero(valor: number): string {
  return Math.round(valor).toLocaleString("en-US");
}

export function sumarMontos(
  valores: readonly (string | null)[],
): string | null {
  let total = 0n;
  let alguno = false;
  for (const valor of valores) {
    if (valor === null) {
      continue;
    }
    const monto = centavos(valor);
    if (monto === null) {
      continue;
    }
    total += monto;
    alguno = true;
  }
  if (!alguno) {
    return null;
  }
  const negativo = total < 0n;
  const absoluto = negativo ? -total : total;
  const entero = absoluto / 100n;
  const fraccion = (absoluto % 100n).toString().padStart(2, "0");
  return `${negativo ? "-" : ""}${entero.toString()}.${fraccion}`;
}

export function formatoCantidad(valor: string | null): string {
  if (valor === null || valor.trim() === "") {
    return "Sin cantidad";
  }
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(valor.trim());
  if (match === null) {
    return valor;
  }
  const fraccion = (match[3] ?? "").replace(/0+$/, "").slice(0, 4);
  const entero = (match[2] ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const signo = match[1] ?? "";
  return fraccion === ""
    ? `${signo}${entero}`
    : `${signo}${entero}.${fraccion}`;
}

const FECHA = new Intl.DateTimeFormat("es-GT", {
  dateStyle: "long",
  timeZone: "America/Guatemala",
});

const HORA = new Intl.DateTimeFormat("es-GT", {
  timeStyle: "short",
  timeZone: "America/Guatemala",
});

const DIA = new Intl.DateTimeFormat("es-GT", {
  day: "numeric",
  month: "long",
  timeZone: "America/Guatemala",
});

export function formatoDia(iso: string | null): string {
  if (iso === null) {
    return "No publicado";
  }
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) {
    return "No publicado";
  }
  return DIA.format(fecha);
}

/** «8:12 a. m.» en Guatemala. */
export function formatoHora(iso: string): string {
  return HORA.format(new Date(iso));
}

export function formatoFecha(iso: string | null): string {
  if (iso === null) {
    return "Sin fecha publicada";
  }
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) {
    return "Sin fecha publicada";
  }
  // Fecha y hora por separado: ICU las une con coma o con «a las» según la
  // versión de Node.
  const hora = HORA.format(fecha);
  const union = hora.startsWith("1:") ? "a la" : "a las";
  return `${FECHA.format(fecha)} ${union} ${hora}`;
}

const CATEGORIAS: Record<string, string> = {
  goods: "Bienes",
  services: "Servicios",
  works: "Obras",
};

export function etiquetaCategoria(valor: string): string {
  return CATEGORIAS[valor] ?? valor;
}

/** El enlace público solo lleva el NOG. No se consulta el HTML de Guatecompras. */
export function urlGuatecompras(nog: string): string {
  return `https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=${encodeURIComponent(nog)}`;
}

const DIA_GT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Guatemala",
});

/** «2026-11-28»: el día en Guatemala. */
export function diaEnGuatemala(fecha: Date): string {
  return DIA_GT.format(fecha);
}
