import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { leerAnalisis, type FiltrosAnalisis } from "./analisis";
import {
  COLUMNAS_CSV_GRUPO,
  contarGruposCercanos,
  csvComprasCercanas,
  gruposCercanos,
  gruposDeNog,
  leerGrupo,
} from "./compras-cercanas";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar compras cercanas");
}

function filtros(search = ""): FiltrosAnalisis {
  const leido = leerAnalisis(new URLSearchParams(search));
  if (!leido.ok) {
    throw new Error(leido.error);
  }
  return leido.filtros;
}

const CAMIP = "52-154";
const GRUPO_CAMIP = "U52-154-P735442-C10578-20261118";
const NOGS_CAMIP = [
  "32132468",
  "32132794",
  "32132999",
  "32190425",
  "32190808",
  "32191847",
];

describe("filtros de compras cercanas", () => {
  it("ventana 0 por omisión; 7 se lee; otro valor da error legible", () => {
    expect(filtros().ventana).toBe(0);
    expect(filtros("ventana=7").ventana).toBe(7);
    expect(leerAnalisis(new URLSearchParams("ventana=3"))).toEqual({
      ok: false,
      error: "ventana debe ser 0 (mismo día) o 7 (hasta 7 días)",
    });
    expect(filtros("pestana=cercanas").pestana).toBe("cercanas");
  });

  it("grupo del CSV: uno válido, ninguno o error legible", () => {
    expect(leerGrupo(new URLSearchParams(`grupo=${GRUPO_CAMIP}`))).toEqual({
      ok: true,
      grupo: GRUPO_CAMIP,
    });
    expect(leerGrupo(new URLSearchParams())).toEqual({ ok: true, grupo: null });
    expect(leerGrupo(new URLSearchParams("grupo=';drop")).ok).toBe(false);
  });
});

describe.skipIf(databaseUrl === undefined)(
  "compras cercanas con el fixture real",
  () => {
    let pool: Pool;

    beforeAll(async () => {
      pool = new Pool({
        connectionString: await crearBaseConFixture(
          databaseUrl!,
          "radar_cercanas_core_test",
        ),
      });
    }, 120_000);

    afterAll(async () => {
      await pool?.end();
    });

    it("con la unidad de CAMIP 3 Zunil: 1 grupo de 6 NOG y Q533,836.80", async () => {
      for (const ventana of [0, 7] as const) {
        const { total, grupos } = await gruposCercanos(
          pool,
          filtros(`unidad=${CAMIP}`),
          ventana,
          10,
        );
        expect(total).toBe(1);
        const [g] = grupos;
        expect(g).toMatchObject({
          id: GRUPO_CAMIP,
          ventana,
          unidad: { gcuc: CAMIP },
          proveedor: {
            id: "GT-NIT-735442",
            nit: "735442",
            nombre: "CENTRO DISTRIBUIDOR SOCIEDAD ANONIMA",
          },
          codigoIgss: "10578",
          n: 6,
          sumaGtq: "533836.80",
          desde: "2026-11-18",
          hasta: "2026-11-18",
          minimoGtq: "88972.80",
          maximoGtq: "88972.80",
          medianaGtq: "88972.80",
          cerca: 6,
        });
        expect(g?.unidad.nombre).toMatch(/CAMIP 3 ZUNIL/);
        expect(g?.entidad.nombre).toMatch(/SEGURIDAD SOCIAL/);
        expect(g?.compras.map((c) => c.nog)).toEqual(NOGS_CAMIP);
        expect(g?.compras.every((c) => c.montoGtq === "88972.80")).toBe(true);
        expect(g?.compras[0]?.titulo).toMatch(/LIRAGLUTIDE/);
      }
    });

    it("sin filtros: los 3 grupos, de mayor a menor suma, con su conteo", async () => {
      const { total, grupos } = await gruposCercanos(pool, filtros(), 0, 10);
      expect(total).toBe(3);
      expect(grupos.map((g) => [g.sumaGtq, g.codigoIgss, g.cerca])).toEqual([
        ["533836.80", "10578", 6],
        ["179721.00", null, 2],
        ["164700.00", null, 0],
      ]);
      expect(grupos[2]).toMatchObject({
        minimoGtq: "80700.00",
        maximoGtq: "84000.00",
        medianaGtq: "82350.00",
      });
      expect(await contarGruposCercanos(pool, filtros(), 0)).toBe(3);
    });

    it("los filtros de Explorar acotan los grupos", async () => {
      const cuenta = (search: string) =>
        contarGruposCercanos(pool, filtros(search), 0);
      expect(await cuenta("proveedor=GT-NIT-735442")).toBe(1);
      expect(await cuenta("codigo_igss=10578")).toBe(1);
      expect(await cuenta("codigo_igss=10403")).toBe(0);
      expect(await cuenta("desde=2026-11&hasta=2026-11")).toBe(3);
      expect(await cuenta("desde=2026-12")).toBe(0);
      expect(
        await cuenta(
          "modalidad=Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)",
        ),
      ).toBe(3);
      expect(await cuenta("modalidad=Licitación Pública (Art. 17 LCE)")).toBe(
        0,
      );
      expect(await cuenta("q=liraglutide")).toBe(1);
      expect(await cuenta("q=xyzzyinexistente")).toBe(0);
    });

    it("gruposDeNog: el NOG 32190808 trae su grupo; uno sin grupo, lista vacía", async () => {
      const grupos = await gruposDeNog(pool, "32190808");
      expect(grupos.map((g) => [g.ventana, g.id, g.n, g.sumaGtq])).toEqual([
        [0, GRUPO_CAMIP, 6, "533836.80"],
        [7, GRUPO_CAMIP, 6, "533836.80"],
      ]);
      expect(await gruposDeNog(pool, "31219187")).toEqual([]);
      expect(await gruposDeNog(pool, "abc")).toEqual([]);
    });

    it("CSV por grupo: la suma del grupo es la suma de sus filas", async () => {
      let texto = "";
      for await (const parte of csvComprasCercanas(
        pool,
        filtros(),
        null,
        { corte: "hoy", filtros: "ninguno" },
        { lote: 2 },
      )) {
        texto += parte;
      }
      const lineas = texto.replace(/^﻿/, "").trimEnd().split("\r\n");
      expect(lineas[2]).toBe(COLUMNAS_CSV_GRUPO.join(","));
      const filas = lineas.slice(3).map((l) => l.split(","));
      expect(filas).toHaveLength(10);
      const centavos = (v: string) => Math.round(Number(v) * 100);
      const porGrupo = new Map<string, { suma: number; filas: number }>();
      for (const f of filas) {
        const g = porGrupo.get(f[0]!) ?? { suma: centavos(f[1]!), filas: 0 };
        // Desde el final: el título puede traer comas.
        g.filas += centavos(f.at(-3)!);
        porGrupo.set(f[0]!, g);
      }
      expect(porGrupo.size).toBe(3);
      for (const g of porGrupo.values()) {
        expect(g.filas).toBe(g.suma);
      }
      // ?grupo= trae solo ese grupo.
      let uno = "";
      for await (const parte of csvComprasCercanas(
        pool,
        filtros(),
        GRUPO_CAMIP,
        {
          corte: "hoy",
          filtros: "ninguno",
        },
      )) {
        uno += parte;
      }
      const deUno = uno.trimEnd().split("\r\n").slice(3);
      expect(deUno.map((l) => l.split(",")[2])).toEqual(NOGS_CAMIP);
    });
  },
);
