import { mensajePalabrasVacias } from "@radar-guatecompras/core/consultas";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cerrarPool } from "@/lib/db";
import { CACHE_ABIERTAS } from "@/lib/http";
import {
  respuestaOportunidad,
  respuestaOportunidades,
} from "../../../../../packages/mcp/src/esquemas";
import { crearBaseConFixture } from "../../../../../test/base-fixture";
import { GET as detalle } from "./[nog]/route";
import { GET } from "./route";

const databaseUrl = process.env.DATABASE_URL;
const AHORA = "2026-11-24T12:00:00-06:00";
const SITIO = "http://localhost:3000";

/**
 * Con búsqueda, la bandeja abre en «nuevas». Estas cuatro son las de
 * «mejoramiento vitamina supervision» el 24 nov 2026 (fixture real).
 */
const NOGS_NUEVAS = ["29956382", "32146396", "29948258", "29870968"];

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar la API");
}

async function pedir(consulta: string) {
  const respuesta = await GET(
    new Request(`http://localhost:3000/api/oportunidades${consulta}`),
  );
  return {
    status: respuesta.status,
    cache: respuesta.headers.get("cache-control"),
    json: await respuesta.json(),
  };
}

async function pedirDetalle(nog: string) {
  const respuesta = await detalle(
    new Request(`http://localhost:3000/api/oportunidades/${nog}`),
    { params: Promise.resolve({ nog }) },
  );
  return {
    status: respuesta.status,
    cache: respuesta.headers.get("cache-control"),
    json: await respuesta.json(),
  };
}

describe("parámetros de /api/oportunidades", () => {
  it("un limit de 21 responde 400", async () => {
    const { status, cache, json } = await pedir("?limit=21");
    expect(status).toBe(400);
    expect(cache).toBe("no-store");
    expect(json).toEqual({ error: "El límite va de 1 a 20" });
  });

  it("limit 0 o que no es un entero responde 400", async () => {
    expect((await pedir("?limit=0")).status).toBe(400);
    expect((await pedir("?limit=abc")).json).toEqual({
      error: "El límite va de 1 a 20",
    });
  });

  it("un rubro o una unidad demasiado largos responden 400", async () => {
    expect((await pedir(`?rubro=${"x".repeat(81)}`)).status).toBe(400);
    expect((await pedir(`?unidad=${"1".repeat(41)}`)).status).toBe(400);
  });

  it("grupo no entra: la API no junta compras casi iguales", async () => {
    for (const valor of ["abc", "30576679", ""]) {
      const respuesta = await pedir(`?grupo=${valor}`);
      expect(respuesta.status).toBe(400);
      expect(respuesta.json).toEqual({
        error:
          "Esta API no junta compras casi iguales: cada compra viene en su fila",
      });
    }
  });

  it("nog y la pestaña guardadas no entran", async () => {
    expect((await pedir("?nog=29956382")).json.error).toMatch(/navegador/);
    expect((await pedir("?vista=guardadas")).status).toBe(400);
  });
});

describe.skipIf(databaseUrl === undefined)(
  "GET /api/oportunidades con el fixture real",
  () => {
    const entorno = {
      DATABASE_URL: process.env.DATABASE_URL,
      RADAR_AHORA: process.env.RADAR_AHORA,
      SITIO_URL: process.env.SITIO_URL,
    };

    beforeAll(async () => {
      process.env.DATABASE_URL = await crearBaseConFixture(
        databaseUrl!,
        "radar_api_oportunidades_test",
      );
      process.env.RADAR_AHORA = AHORA;
      process.env.SITIO_URL = SITIO;
    }, 120_000);

    afterAll(async () => {
      await cerrarPool();
      process.env.DATABASE_URL = entorno.DATABASE_URL;
      process.env.RADAR_AHORA = entorno.RADAR_AHORA;
      process.env.SITIO_URL = entorno.SITIO_URL;
    });

    it("modalidad filtra y viene en filtros; una desconocida es 400", async () => {
      const { json } = await pedir(
        "?vista=todas&modalidad=licitacion&limit=20",
      );
      expect(json.filtros.modalidad).toEqual(["licitacion"]);
      expect(json.total).toBe(json.compras.length);
      expect(json.total).toBeGreaterThan(0);
      for (const { modalidad } of json.compras) {
        expect(modalidad).toMatch(/licitación/iu);
      }
      expect((await pedir("?vista=todas")).json.filtros).not.toHaveProperty(
        "modalidad",
      );
      expect(await pedir("?modalidad=directa")).toMatchObject({
        status: 400,
        json: { error: "La modalidad “directa” no existe" },
      });
    });

    it("q trae las cuatro compras nuevas conocidas", async () => {
      const { status, cache, json } = await pedir(
        "?q=mejoramiento+vitamina+supervision",
      );
      expect(status).toBe(200);
      expect(cache).toBe(CACHE_ABIERTAS);
      expect(json.filtros).toMatchObject({
        q: "mejoramiento vitamina supervision",
        vista: "nuevas",
        pagina: 1,
        limit: 10,
      });
      expect(json.aviso).toBeNull();
      expect(json.compras.map((c: { nog: string }) => c.nog)).toEqual(
        NOGS_NUEVAS,
      );
      // total es el de la vista: aquí, las cuatro nuevas.
      expect(json.total).toBe(NOGS_NUEVAS.length);
      expect(json.nuevas).toBe(NOGS_NUEVAS.length);
      const una = json.compras[0];
      expect(una).toMatchObject({
        nog: "29956382",
        departamento: "ESCUINTLA",
        nueva: true,
        coincide: ["mejoramiento"],
        url_radar: `${SITIO}/oportunidades/29956382`,
        url_guatecompras:
          "https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=29956382",
      });
      expect(una.titulo).toEqual(expect.any(String));
      expect(una.titulo).not.toBe(una.titulo.toLocaleUpperCase("es-GT"));
      expect(una.plazo === null || typeof una.plazo.n === "number").toBe(true);
      expect(
        una.parecidas === null || typeof una.parecidas.n === "number",
      ).toBe(true);
    });

    it("?rubro= y ?unidad= filtran, y abren en «nuevas» como q", async () => {
      const nogs = async (consulta: string) => {
        const { json } = await pedir(`${consulta}&vista=todas&limit=20`);
        return json.compras.map((c: { nog: string }) => c.nog).sort();
      };
      const rubro = encodeURIComponent(
        "Limpieza, fumigación y artículos afines",
      );
      expect(await nogs(`?rubro=${rubro}`)).toEqual(["25454005", "30640318"]);
      expect(await nogs("?unidad=212-4")).toEqual(["29948258", "29956382"]);

      const { json } = await pedir("?unidad=212-4");
      expect(json.filtros).toMatchObject({
        unidad: ["212-4"],
        vista: "nuevas",
      });
      expect(json.filtros).not.toHaveProperty("rubro");
    });

    it("sin rubro ni unidad, el contrato es el de siempre", async () => {
      const { json } = await pedir("");
      expect(Object.keys(json)).toEqual([
        "filtros",
        "total",
        "nuevas",
        "meses",
        "aviso",
        "compras",
      ]);
      expect(json.filtros).toEqual({
        q: null,
        excluir: null,
        departamento: [],
        vista: "todas",
        pagina: 1,
        limit: 10,
      });
      expect(json).toEqual((await pedir("?rubro=&unidad=")).json);
    });

    it("total cuenta la vista pedida, no todas las abiertas", async () => {
      // Retalhuleu tiene una abierta en el fixture y ninguna es nueva.
      const nuevas = await pedir("?departamento=Retalhuleu");
      expect(nuevas.json.filtros.vista).toBe("nuevas");
      expect(nuevas.json.compras).toEqual([]);
      expect(nuevas.json.total).toBe(0);
      expect(nuevas.json.nuevas).toBe(0);

      const todas = await pedir("?departamento=Retalhuleu&vista=todas");
      expect(todas.json.filtros.vista).toBe("todas");
      expect(todas.json.compras.map((c: { nog: string }) => c.nog)).toEqual([
        "28873629",
      ]);
      expect(todas.json.total).toBe(1);
      expect(todas.json.nuevas).toBe(0);
    });

    it("excluir quita la compra de vitamina", async () => {
      const { json } = await pedir(
        "?q=mejoramiento+vitamina+supervision&excluir=vitamina",
      );
      const nogs = json.compras.map((c: { nog: string }) => c.nog);
      expect(nogs).toEqual(["29956382", "29948258", "29870968"]);
      expect(nogs).not.toContain("32146396");
    });

    it("un departamento filtra", async () => {
      const { json } = await pedir("?departamento=Escuintla&vista=todas");
      expect(json.filtros.departamento).toEqual(["Escuintla"]);
      expect(json.filtros.vista).toBe("todas");
      expect(json.compras.map((c: { nog: string }) => c.nog)).toEqual([
        "29956382",
        "29948258",
      ]);
      expect(
        json.compras.every(
          (c: { departamento: string }) => c.departamento === "ESCUINTLA",
        ),
      ).toBe(true);
    });

    it("q de palabras comunes avisa y no trae compras", async () => {
      const { json } = await pedir("?q=de+la");
      expect(json.total).toBe(0);
      expect(json.compras).toEqual([]);
      expect(json.aviso).toBe(mensajePalabrasVacias("de la"));
    });

    it("sin q el límite por omisión es 10 y el total es el de la bandeja", async () => {
      const { json } = await pedir("");
      expect(json.filtros.limit).toBe(10);
      expect(json.compras).toHaveLength(10);
      expect(json.total).toBe(32);
      expect(json.nuevas).toBe(4);
      expect(json.meses).toBe(1);
    });

    it("un NOG adjudicado en el detalle da 404; uno abierto, plazo y parecidas", async () => {
      const adjudicado = await pedirDetalle("29921414");
      expect(adjudicado.status).toBe(404);
      expect(adjudicado.cache).toBe("no-store");
      expect(adjudicado.json.error).toMatch(/no es una compra abierta/);

      const abierto = await pedirDetalle("29956382");
      expect(abierto.status).toBe(200);
      expect(abierto.cache).toBe(CACHE_ABIERTAS);
      expect(abierto.json).toMatchObject({
        nog: "29956382",
        estado: "Vigente",
        cierre_estado: "vigente",
        cierre_ofertas: null,
        url_radar: `${SITIO}/oportunidades/29956382`,
      });
      expect(
        abierto.json.parecidas === null || abierto.json.parecidas.n >= 0,
      ).toBe(true);
      if (abierto.json.parecidas !== null) {
        expect(abierto.json.parecidas.compras.length).toBeLessThanOrEqual(10);
        for (const compra of abierto.json.parecidas.compras) {
          expect(compra.nog).toMatch(/^[1-9]\d+$/);
        }
      }
    });

    it("el JSON del detalle con parecidas no cambia (sin los valores de las gráficas)", async () => {
      // 31947042 (real, en Evaluación, 6 parecidas) se reabre y se deja como
      // estaba. La instantánea se tomó con el código de main (3eee1fe).
      const { Pool } = await import("pg");
      const db = new Pool({ connectionString: process.env.DATABASE_URL });
      const estado = (valor: string) =>
        db.query("UPDATE tenders SET status_detail = $1 WHERE nog = 31947042", [
          valor,
        ]);
      const antes = await db.query<{ status_detail: string }>(
        "SELECT status_detail FROM tenders WHERE nog = 31947042",
      );
      try {
        await estado("Vigente");
        const { status, json } = await pedirDetalle("31947042");
        expect(status).toBe(200);
        expect(json.parecidas.n).toBe(6);
        expect(json).toMatchSnapshot();
      } finally {
        await estado(antes.rows[0]!.status_detail);
        await db.end();
      }
    });

    it("la API sigue por unidad y rubro: lista y detalle no cambian", async () => {
      // 32132468 (Liraglutide, real) tiene 5 compras del mismo producto. En la
      // 6-1 tiene 2 de unidad y rubro: por producto, la respuesta sería otra.
      // Las instantáneas se tomaron con el código de main (8011ec4).
      const { Pool } = await import("pg");
      const db = new Pool({ connectionString: process.env.DATABASE_URL });
      const NOG = "32132468";
      const { rows } = await db.query<Record<string, unknown>>(
        "SELECT status_detail, tender_end, unit_gcuc FROM tenders WHERE nog = $1",
        [NOG],
      );
      const poner = (fila: Record<string, unknown>) =>
        db.query(
          "UPDATE tenders SET status_detail = $2, tender_end = $3, unit_gcuc = $4 WHERE nog = $1",
          [NOG, fila.status_detail, fila.tender_end, fila.unit_gcuc],
        );
      try {
        await poner({
          status_detail: "Vigente",
          tender_end: null,
          unit_gcuc: "6-1",
        });
        const lista = await pedir("?q=liraglutide&vista=todas");
        expect(lista.json.compras).toHaveLength(1);
        expect(lista.json.compras[0].parecidas.n).toBe(2);
        expect(lista.json).toMatchSnapshot();
        const { json } = await pedirDetalle(NOG);
        expect(json.parecidas.n).toBe(2);
        expect(json).toMatchSnapshot();
      } finally {
        await poner(rows[0]!);
        await db.end();
      }
    });

    it("cierre_publicado: opcional, el MCP publicado lo tolera y al cerrar ya no sale", async () => {
      const NOG = "29956382";
      const { Pool } = await import("pg");
      const db = new Pool({ connectionString: process.env.DATABASE_URL });
      const cierra = (fecha: string | null) =>
        db.query("UPDATE tenders SET tender_end = $1 WHERE nog = $2", [
          fecha,
          NOG,
        ]);
      const lista = () => pedir("?q=mejoramiento&vista=todas&limit=20");
      const una = (json: { compras: { nog: string }[] }) =>
        json.compras.find((c) => c.nog === NOG);
      try {
        const antes = await lista();
        expect(una(antes.json)).not.toHaveProperty("cierre_publicado");

        await cierra("2026-11-24T12:01:00-06:00");
        const abierta = await lista();
        const cierre = { cierre_publicado: "2026-11-24T18:01:00.000Z" };
        expect(una(abierta.json)).toMatchObject(cierre);
        const ficha = await pedirDetalle(NOG);
        // cierre_estado no cambia: el MCP lo valida contra una lista fija.
        expect(ficha.json).toMatchObject({
          ...cierre,
          cierre_estado: "vigente",
          cierre_ofertas: null,
        });
        expect(respuestaOportunidades.safeParse(abierta.json).success).toBe(
          true,
        );
        expect(respuestaOportunidad.safeParse(ficha.json).success).toBe(true);

        await cierra(AHORA);
        const cerrada = await lista();
        expect(una(cerrada.json)).toBeUndefined();
        expect(cerrada.json.total).toBe(abierta.json.total - 1);
        const detalleCerrado = await pedirDetalle(NOG);
        expect(detalleCerrado.status).toBe(404);
        expect(detalleCerrado.json.error).toMatch(/no han cerrado/);
      } finally {
        await cierra(null);
        await db.end();
      }
    });

    it("un NOG que no está cargado da 404 y uno inválido da 400", async () => {
      const ausente = await pedirDetalle("1");
      expect(ausente.status).toBe(404);
      expect(ausente.json.error).toMatch(/no está|No existe/);
      const invalido = await pedirDetalle("abc");
      expect(invalido.status).toBe(400);
      expect(invalido.cache).toBe("no-store");
    });
  },
);
