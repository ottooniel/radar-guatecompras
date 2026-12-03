import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cerrarPool } from "@/lib/db";
import { crearBaseConFixture } from "../../../../../../test/base-fixture";
import { GET } from "./route";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar el CSV");
}

async function pedir(consulta: string) {
  const respuesta = await GET(
    new Request(`http://localhost/analisis/csv${consulta}`),
  );
  const bytes = new Uint8Array(await respuesta.arrayBuffer());
  return { respuesta, bytes, texto: new TextDecoder().decode(bytes) };
}

describe.skipIf(databaseUrl === undefined)("GET /analisis/csv", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = await crearBaseConFixture(
      databaseUrl!,
      "radar_csv_test",
    );
  }, 120_000);

  afterAll(async () => {
    await cerrarPool();
    process.env.DATABASE_URL = databaseUrl;
  });

  it("UTF-8 con BOM, corte y filtros arriba, una fila por proceso", async () => {
    const { respuesta, bytes, texto } = await pedir(
      "?codigo_igss=10578&pestana=unidad",
    );
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("content-type")).toBe(
      "text/csv; charset=utf-8",
    );
    expect(respuesta.headers.get("content-disposition")).toMatch(
      /^attachment; filename="radar-analisis-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lineas = texto.replace(/^﻿/, "").trimEnd().split("\r\n");
    expect(lineas[0]).toMatch(/^# Radar Guatecompras\. Datos al /);
    expect(lineas[1]).toBe("# Filtros: codigo_igss=10578");
    expect(lineas[2]).toMatch(/^Número,Tipo,ocid,Qué se compró,/);
    // El fixture tiene 6 procesos adjudicados con el código 10578.
    expect(lineas).toHaveLength(3 + 6);
    expect(lineas.slice(3).every((l) => /^\d+,NOG,ocds-/.test(l))).toBe(true);
  });

  it("sin filtros lo dice; el tramo de días sí cuenta", async () => {
    expect((await pedir("")).texto.split("\r\n")[1]).toMatch(
      /^# Filtros: ninguno/,
    );
    expect((await pedir("?dias=0-7")).texto.split("\r\n")[1]).toBe(
      "# Filtros: dias=0-7",
    );
  });

  it("pestana y pagina se ignoran, aunque no sean válidas", async () => {
    const base = await pedir("?codigo_igss=10578");
    for (const extra of ["&pagina=1e1&pestana=otra", "&pagina=999"]) {
      const { respuesta, texto } = await pedir(`?codigo_igss=10578${extra}`);
      expect(respuesta.status).toBe(200);
      expect(texto).toBe(base.texto);
    }
  });

  it("filtro inválido: 400 con el error", async () => {
    const { respuesta } = await pedir("?codigo_igss=abc");
    expect(respuesta.status).toBe(400);
  });
});
