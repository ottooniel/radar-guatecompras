/**
 * Reescribe los contactos del fixture de pruebas.
 * Mismo valor real → mismo falso, en el orden del archivo (determinista).
 * Pensado para el extracto original: si un valor ya es falso, se queda.
 *
 *   pnpm exec tsx packages/etl/scripts/anonimizar-fixture.ts [archivo]
 *
 * Sin archivo, el de noviembre (2026-11-muestra.json).
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const FIXTURE = fileURLToPath(
  new URL("../test/fixtures/2026-11-muestra.json", import.meta.url),
);

const ROL_JUNTA = "awardComiteeMember";
const CALLE_FALSA = "DIRECCIÓN DE PRUEBA";

interface Contacto {
  name?: string;
  email?: string;
  telephone?: string;
  faxNumber?: string;
}

interface Parte {
  identifier?: { scheme?: string; id?: string };
  address?: {
    streetAddress?: string;
    locality?: string;
    region?: string;
  };
  contactPoint?: Contacto;
  /** Otros contactos del mismo party. El OCDS los trae aparte de contactPoint. */
  additionalContactPoints?: Contacto[];
  roles?: string[];
  id?: string;
  name?: string;
}

interface RecordOcds {
  compiledRelease?: {
    parties?: Parte[];
    buyer?: { id?: string; name?: string };
    tender?: Record<string, unknown>;
    awards?: unknown;
    bids?: unknown;
  };
}

interface Paquete {
  uri?: string;
  version?: string;
  license?: string;
  publicationPolicy?: string;
  records: RecordOcds[];
}

/** Asigna 1, 2, 3… la primera vez que ve cada valor. Un falso ya escrito no cambia. */
class Serie {
  private n = 0;
  private readonly vistos = new Map<string, string>();

  constructor(
    private readonly formato: (n: number) => string,
    private readonly yaFalso: RegExp,
  ) {}

  obtener(real: string): string {
    const previo = this.vistos.get(real);
    if (previo !== undefined) {
      return previo;
    }
    const coincide = this.yaFalso.exec(real);
    const numero = coincide?.[1];
    if (numero !== undefined) {
      this.n = Math.max(this.n, Number(numero));
      this.vistos.set(real, real);
      return real;
    }
    this.n += 1;
    const falso = this.formato(this.n);
    this.vistos.set(real, falso);
    return falso;
  }
}

interface Series {
  correos: Serie;
  telefonos: Serie;
  nombresContacto: Serie;
  nitsJunta: Serie;
}

function seriesNuevas(): Series {
  return {
    correos: new Serie(
      (n) => `contacto-${n}@ejemplo.invalid`,
      /^contacto-(\d+)@ejemplo\.invalid$/,
    ),
    telefonos: new Serie((n) => `0000${n}`, /^0000(\d+)$/),
    nombresContacto: new Serie((n) => `CONTACTO ${n}`, /^CONTACTO (\d+)$/),
    nitsJunta: new Serie((n) => `FALSO${n}`, /^FALSO(\d+)$/),
  };
}

export function anonimizarPaquete(paquete: Paquete): Paquete {
  const series = seriesNuevas();
  const copia = structuredClone(paquete);
  for (const record of copia.records) {
    const partes = record.compiledRelease?.parties;
    if (partes === undefined) {
      continue;
    }
    const paresNit: (readonly [string, string])[] = [];
    for (const parte of partes) {
      anonimizarParte(parte, paresNit, series);
    }
    if (paresNit.length > 0) {
      reemplazarEn(record, paresNit);
    }
  }
  return copia;
}

function anonimizarParte(
  parte: Parte,
  paresNit: (readonly [string, string])[],
  series: Series,
): void {
  const roles = parte.roles ?? [];
  const comprador = roles.includes("buyer");
  const contactos = [
    ...(parte.contactPoint === undefined ? [] : [parte.contactPoint]),
    ...(parte.additionalContactPoints ?? []),
  ];
  for (const contacto of contactos) {
    if (contacto.email !== undefined) {
      contacto.email = series.correos.obtener(
        exigirTexto(contacto.email, "email"),
      );
    }
    if (contacto.telephone !== undefined) {
      contacto.telephone = series.telefonos.obtener(
        exigirTexto(contacto.telephone, "telephone"),
      );
    }
    if (contacto.faxNumber !== undefined) {
      contacto.faxNumber = series.telefonos.obtener(
        exigirTexto(contacto.faxNumber, "faxNumber"),
      );
    }
    if (!comprador && contacto.name !== undefined) {
      contacto.name = series.nombresContacto.obtener(
        exigirTexto(contacto.name, "contactPoint.name"),
      );
    }
  }
  if (!comprador && parte.address?.streetAddress !== undefined) {
    parte.address.streetAddress = CALLE_FALSA;
  }
  if (!roles.includes(ROL_JUNTA)) {
    return;
  }
  const nit = parte.identifier?.id;
  if (nit === undefined || nit === "") {
    throw new Error("Hay un miembro de junta sin NIT");
  }
  const falso = series.nitsJunta.obtener(nit);
  const numero = /^FALSO(\d+)$/.exec(falso)?.[1];
  if (numero === undefined) {
    throw new Error(`NIT falso inesperado: ${falso}`);
  }
  parte.name = `MIEMBRO DE JUNTA ${numero}`;
  paresNit.push([nit, falso]);
}

function exigirTexto(valor: unknown, campo: string): string {
  if (typeof valor !== "string") {
    throw new Error(`${campo} no es texto`);
  }
  return valor;
}

/** El NIT real y el que va dentro de `GT-NIT-…`, en cualquier texto del record. */
function reemplazarEn(
  valor: unknown,
  pares: readonly (readonly [string, string])[],
): void {
  if (Array.isArray(valor)) {
    for (const item of valor) {
      reemplazarEn(item, pares);
    }
    return;
  }
  if (valor === null || typeof valor !== "object") {
    return;
  }
  const objeto = valor as Record<string, unknown>;
  for (const clave of Object.keys(objeto)) {
    const actual = objeto[clave];
    if (typeof actual === "string") {
      objeto[clave] = aplicarPares(actual, pares);
    } else {
      reemplazarEn(actual, pares);
    }
  }
}

function aplicarPares(
  texto: string,
  pares: readonly (readonly [string, string])[],
): string {
  const ordenados = [...pares].sort((a, b) => b[0].length - a[0].length);
  let salida = texto;
  for (const [real, falso] of ordenados) {
    if (real === "" || real === falso) {
      continue;
    }
    const re = new RegExp(
      `(?<![A-Za-z0-9])${escapar(real)}(?![A-Za-z0-9])`,
      "g",
    );
    salida = salida.replace(re, falso);
  }
  return salida;
}

function escapar(valor: string): string {
  return valor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Lo que la anonimización no puede mover: compradores, proveedores, ofertas,
 * montos, fechas, región y localidad. Los documentos se omiten porque un NIT
 * de la junta, si apareciera en una URL del mismo record, sí se reemplaza.
 */
export function instantaneaEstable(paquete: Paquete): unknown {
  return {
    uri: paquete.uri,
    version: paquete.version,
    license: paquete.license,
    publicationPolicy: paquete.publicationPolicy,
    records: paquete.records.map((record) => {
      const cr = record.compiledRelease;
      const tender = cr?.tender;
      const tenderSinDocumentos = { ...tender };
      delete tenderSinDocumentos.documents;
      return {
        buyer: cr?.buyer ?? null,
        tender: tender === undefined ? null : tenderSinDocumentos,
        awards: cr?.awards ?? null,
        bids: cr?.bids ?? null,
        parties: (cr?.parties ?? []).map((parte) => {
          const junta = (parte.roles ?? []).includes(ROL_JUNTA);
          const comprador = (parte.roles ?? []).includes("buyer");
          return {
            roles: parte.roles ?? [],
            region: parte.address?.region ?? null,
            locality: parte.address?.locality ?? null,
            id: junta ? null : (parte.id ?? null),
            name: junta ? null : (parte.name ?? null),
            identifier: junta
              ? { scheme: parte.identifier?.scheme ?? null }
              : (parte.identifier ?? null),
            street: comprador ? (parte.address?.streetAddress ?? null) : null,
            contactName: comprador ? (parte.contactPoint?.name ?? null) : null,
          };
        }),
      };
    }),
  };
}

async function main(): Promise<void> {
  const archivo = process.argv[2] ?? FIXTURE;
  const original = JSON.parse(await readFile(archivo, "utf8")) as Paquete;
  const anonimo = anonimizarPaquete(original);
  const antes = JSON.stringify(instantaneaEstable(original));
  const despues = JSON.stringify(instantaneaEstable(anonimo));
  if (antes !== despues) {
    throw new Error(
      "La anonimización movió compradores, proveedores, ofertas, montos, fechas, región o localidad",
    );
  }
  await writeFile(archivo, `${JSON.stringify(anonimo)}\n`);
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main();
}
