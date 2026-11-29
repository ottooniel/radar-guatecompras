/**
 * Sondeo contra el servicio real: baja cada versión (release) de una muestra
 * de procesos y anota en cuál cambia `tender.statusDetails` de «Vigente» a
 * otro estado. Sirve para validar la regla del cierre de ofertas que usa el
 * ETL, que solo ve la fecha de cada versión, no su contenido.
 *
 * Uso: pnpm sondeo-cierre --mes YYYY-MM [--muestra 150] [--salida archivo.json]
 */
import { mkdtemp, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { descargarZip, extraerJsonDelZip } from "./descarga.js";
import { parsearMes } from "./meses.js";

interface ReleaseLink {
  url: string;
  date: string;
  tag: string[];
}
interface Registro {
  ocid: string;
  releases: ReleaseLink[];
  compiledRelease: {
    tender?: {
      id?: string;
      statusDetails?: string;
      procurementMethodDetails?: string;
      datePublished?: string;
      tenderPeriod?: { startDate?: string; endDate?: string };
    };
    bids?: { details?: { date?: string }[] };
    awards?: { date?: string }[];
  };
}

function argumento(nombre: string, porDefecto?: string): string {
  const i = process.argv.indexOf(`--${nombre}`);
  const valor = i >= 0 ? process.argv[i + 1] : porDefecto;
  if (valor === undefined) {
    throw new Error(`Falta --${nombre}`);
  }
  return valor;
}

async function bajarVersion(
  url: string,
): Promise<Record<string, unknown> | null> {
  for (let intento = 1; intento <= 3; intento += 1) {
    try {
      const r = await fetch(url, {
        headers: { "user-agent": "radar-guatecompras-etl" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) {
        throw new Error(`HTTP ${r.status}`);
      }
      const cuerpo = (await r.json()) as Record<string, unknown>;
      const lista = cuerpo.releases;
      if (Array.isArray(lista) && lista.length > 0) {
        return lista[0] as Record<string, unknown>;
      }
      return cuerpo;
    } catch (error) {
      if (intento === 3) {
        console.error(`${url}: ${String(error)}`);
        return null;
      }
      await new Promise((ok) => setTimeout(ok, 1500 * intento));
    }
  }
  return null;
}

function barajar<T>(lista: T[], semilla: number): T[] {
  let s = semilla;
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i -= 1) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [copia[i], copia[j]] = [copia[j] as T, copia[i] as T];
  }
  return copia;
}

const mes = parsearMes(argumento("mes"));
const muestra = Number(argumento("muestra", "150"));
const salida = argumento("salida", `sondeo-cierre-${mes.clave}.json`);
const dir = await mkdtemp(join(tmpdir(), "sondeo-"));
await descargarZip(mes, join(dir, "mes.zip"));
await extraerJsonDelZip(join(dir, "mes.zip"), join(dir, "mes.json"));
const paquete = JSON.parse(readFileSync(join(dir, "mes.json"), "utf8")) as {
  records: Registro[];
};
const candidatos = paquete.records.filter(
  (r) =>
    r.releases.length >= 2 &&
    r.compiledRelease.tender?.statusDetails !== "Vigente",
);
console.log(
  `records=${paquete.records.length} candidatos=${candidatos.length}`,
);
const elegidos = barajar(candidatos, 20261129).slice(0, muestra);

const resultado: unknown[] = [];
let hechos = 0;
const cola = [...elegidos];
async function trabajador(): Promise<void> {
  for (;;) {
    const r = cola.shift();
    if (r === undefined) {
      return;
    }
    const versiones = [];
    for (const link of r.releases) {
      const v = await bajarVersion(link.url);
      const tender = (v?.tender ?? {}) as Record<string, unknown>;
      const periodo = (tender.tenderPeriod ?? {}) as Record<string, unknown>;
      const bids = (v?.bids ?? {}) as { details?: unknown[] };
      versiones.push({
        date: link.date,
        tag: link.tag,
        ok: v !== null,
        statusDetails: tender.statusDetails ?? null,
        status: tender.status ?? null,
        endDate: periodo.endDate ?? null,
        startDate: periodo.startDate ?? null,
        bids: Array.isArray(bids.details) ? bids.details.length : null,
        awards: Array.isArray(v?.awards)
          ? (v.awards as unknown[]).length
          : null,
      });
    }
    const t = r.compiledRelease.tender ?? {};
    resultado.push({
      ocid: r.ocid,
      modalidad: t.procurementMethodDetails ?? null,
      estado: t.statusDetails ?? null,
      publicado: t.datePublished ?? null,
      endDateCompilado: t.tenderPeriod?.endDate ?? null,
      ofertas: (r.compiledRelease.bids?.details ?? []).map(
        (b) => b.date ?? null,
      ),
      adjudicaciones: (r.compiledRelease.awards ?? []).map(
        (a) => a.date ?? null,
      ),
      versiones,
    });
    hechos += 1;
    if (hechos % 10 === 0) {
      console.log(`${hechos}/${elegidos.length} ${new Date().toISOString()}`);
      await writeFile(
        salida,
        JSON.stringify({ mes: mes.clave, parcial: true, resultado }),
      );
    }
  }
}
await Promise.all([trabajador(), trabajador(), trabajador()]);
await writeFile(salida, JSON.stringify({ mes: mes.clave, resultado }, null, 1));
console.log(`Escrito ${salida}`);
