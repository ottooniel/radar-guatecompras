import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import {
  COLUMNAS_CSV,
  COLUMNAS_CSV_ADJUDICACION,
  csvAnalisis,
  leerAnalisis,
  MAX_FILAS_CSV,
  totalCsv,
  type FiltrosAnalisis,
  type FormatoCsv,
} from "./analisis";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar el CSV");
}

function filtros(search = ""): FiltrosAnalisis {
  const leido = leerAnalisis(new URLSearchParams(search));
  if (!leido.ok) {
    throw new Error(leido.error);
  }
  return leido.filtros;
}

/** Filas de un CSV (RFC 4180), sin el BOM. */
function leerCsv(texto: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = "";
  let comillas = false;
  const t = texto.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') {
        celda += '"';
        i++;
      } else if (c === '"') {
        comillas = false;
      } else {
        celda += c;
      }
    } else if (c === '"') {
      comillas = true;
    } else if (c === ",") {
      fila.push(celda);
      celda = "";
    } else if (c === "\r" && t[i + 1] === "\n") {
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = "";
      i++;
    } else {
      celda += c;
    }
  }
  return filas;
}

// El proceso del fixture con tres proveedores vigentes.
const NOG_VARIOS = "32555628";

describe.skipIf(databaseUrl === undefined)("CSV por partes", () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = new Pool({
      connectionString: await crearBaseConFixture(
        databaseUrl!,
        "radar_csv_partes_test",
      ),
    });
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
  });

  async function csv(
    search: string,
    por: Exclude<FormatoCsv, "grupo">,
    opciones?: { limite?: number; lote?: number },
  ): Promise<string> {
    let texto = "";
    for await (const parte of csvAnalisis(
      pool,
      filtros(search),
      por,
      { corte: "hoy", filtros: "ninguno" },
      opciones,
    )) {
      texto += parte;
    }
    return texto;
  }

  it("el tope es de 50,000 procesos", () => {
    expect(MAX_FILAS_CSV).toBe(50_000);
  });

  it("por lotes de 3 sale igual que de una vez, completo y bien formado", async () => {
    for (const por of ["proceso", "adjudicacion"] as const) {
      const entero = await csv("", por);
      const partido = await csv("", por, { lote: 3 });
      expect(partido).toBe(entero);
      const [, , encabezado, ...filas] = leerCsv(entero);
      expect(encabezado).toEqual(
        por === "proceso" ? [...COLUMNAS_CSV] : [...COLUMNAS_CSV_ADJUDICACION],
      );
      expect(filas.length).toBeGreaterThanOrEqual(38);
      expect(filas.every((f) => f.length === encabezado!.length)).toBe(true);
      expect(entero.endsWith("\r\n")).toBe(true);
    }
    // 38 adjudicados en el fixture: una fila por proceso, todos distintos.
    const numeros = leerCsv(await csv("", "proceso", { lote: 3 }))
      .slice(3)
      .map((f) => f[0]);
    expect(new Set(numeros).size).toBe(38);
  });

  it("si se corta, lo dice y trae justo el límite", async () => {
    const texto = await csv("", "proceso", { limite: 10, lote: 4 });
    expect(texto).toContain("Se incluyen los primeros 10 de 38 procesos");
    expect(leerCsv(texto).slice(3)).toHaveLength(10);
  });

  it("totalCsv cuenta lo mismo que el CSV, con tramo y filtros", async () => {
    for (const search of ["", "dias=8-14", "entidad=2342855", "q=jeringas"]) {
      const filas = leerCsv(await csv(search, "proceso")).slice(3);
      expect(await totalCsv(pool, filtros(search))).toBe(filas.length);
    }
    expect(await totalCsv(pool, filtros())).toBe(38);
  });

  it("con proveedor, el CSV por adjudicación trae solo sus filas; el por proceso no cambia", async () => {
    const proveedor = "GT-NIT-3306224";
    const filas = leerCsv(
      await csv(`proveedor=${proveedor}`, "adjudicacion"),
    ).slice(3);
    expect(filas.length).toBeGreaterThan(0);
    expect(new Set(filas.map((f) => f[10]))).toEqual(new Set(["3306224"]));
    expect(filas.map((f) => f[0])).toContain(NOG_VARIOS);
    // Por proceso: el NOG con tres proveedores sigue listando los tres.
    const proceso = leerCsv(await csv(`proveedor=${proveedor}`, "proceso"))
      .slice(3)
      .find((f) => f[0] === NOG_VARIOS);
    expect(proceso?.[13]?.split(" | ")).toHaveLength(3);
  });

  it("un proveedor con dos nombres en el mismo NOG sale con el de su adjudicación más reciente", async () => {
    // El fixture no trae el caso: dos adjudicaciones del NOG pasan a ser del
    // mismo proveedor, con nombres y fechas distintos.
    const { rows } = await pool.query<{ id: string }>(
      `SELECT id::text FROM awards
       WHERE nog = $1 AND status_detail IS DISTINCT FROM 'Inhabilitado'
       ORDER BY id LIMIT 2`,
      [NOG_VARIOS],
    );
    const [vieja, nueva] = rows.map((r) => r.id);
    await pool.query(
      `UPDATE awards SET supplier_id = 'GT-NIT-1', supplier_name = 'NOMBRE VIEJO',
         award_date = '2026-11-01T12:00:00Z' WHERE id = $1`,
      [vieja],
    );
    await pool.query(
      `UPDATE awards SET supplier_id = 'GT-NIT-1', supplier_name = 'NOMBRE NUEVO',
         award_date = '2026-11-20T12:00:00Z' WHERE id = $1`,
      [nueva],
    );
    // Va al final: cambia la base de este archivo.
    const adj = leerCsv(await csv("", "adjudicacion"))
      .slice(3)
      .filter((f) => f[0] === NOG_VARIOS && f[10] === "1");
    expect(adj.map((f) => f[11])).toEqual(["NOMBRE NUEVO"]);
    const proc = leerCsv(await csv("", "proceso"))
      .slice(3)
      .find((f) => f[0] === NOG_VARIOS);
    expect(proc?.[14]?.split(" | ")).toContain("NOMBRE NUEVO");
    expect(proc?.[14]).not.toContain("NOMBRE VIEJO");
  });
});
