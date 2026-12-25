import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import {
  aCsv,
  leerFormatoCsv,
  nitSinPrefijo,
  agruparPor,
  consultaAnalisis,
  entidadEnPalabras,
  histogramaDias,
  leerAnalisis,
  MAX_PAGINA,
  opcionesAnalisis,
  opcionesDeBandeja,
  palabrasConResultados,
  palabrasDe,
  palabrasParaProbar,
  encabezadoCsv,
  procesosAnalisis,
  resumenAnalisis,
  SQL_OPCIONES,
  SQL_PALABRAS,
  sugerir,
  TRAMOS,
  vaciarCacheOpcionesAnalisis,
  type FiltrosAnalisis,
} from "./analisis";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar el análisis");
}

function filtros(search = ""): FiltrosAnalisis {
  const leido = leerAnalisis(new URLSearchParams(search));
  if (!leido.ok) {
    throw new Error(leido.error);
  }
  return leido.filtros;
}

/** percentile_cont de Postgres: interpolación lineal entre vecinos. */
function percentil(valores: number[], p: number): number {
  const orden = [...valores].sort((a, b) => a - b);
  const posicion = p * (orden.length - 1);
  const abajo = Math.floor(posicion);
  const arriba = Math.ceil(posicion);
  const a = orden[abajo] ?? Number.NaN;
  const b = orden[arriba] ?? Number.NaN;
  return a + (b - a) * (posicion - abajo);
}

it("comparte la recarga de rubros y permite reintentar si falla", async () => {
  vaciarCacheOpcionesAnalisis();
  const consultas: string[] = [];
  const db = {
    query: async (sql: string) => {
      consultas.push(sql);
      if (consultas.length === 2) {
        throw new Error("consulta fallida");
      }
      return { rows: [{ valor: "Salud" }] };
    },
  } as unknown as Pool;
  const opciones = { rubros: ["Salud"], unidades: [] };
  const vencimiento = 10 * 60 * 1000;
  const pedirDosVeces = (ahora: number) => [
    opcionesDeBandeja(db, [], ahora),
    opcionesDeBandeja(db, [], ahora),
  ];

  try {
    expect(await Promise.all(pedirDosVeces(0))).toEqual([opciones, opciones]);
    expect(consultas).toEqual([SQL_OPCIONES.rubros]);

    for (const resultado of await Promise.allSettled(
      pedirDosVeces(vencimiento),
    )) {
      expect(resultado).toMatchObject({
        status: "rejected",
        reason: new Error("consulta fallida"),
      });
    }
    expect(consultas).toHaveLength(2);

    expect(await Promise.all(pedirDosVeces(vencimiento))).toEqual([
      opciones,
      opciones,
    ]);
    expect(consultas).toHaveLength(3);
  } finally {
    vaciarCacheOpcionesAnalisis();
  }
});

describe("filtros de la URL", () => {
  it("sin parámetros: pestaña procesos, página 1, todo null", () => {
    expect(filtros()).toEqual({
      q: null,
      entidad: null,
      unidad: null,
      modalidad: null,
      rubro: null,
      departamento: null,
      proveedor: null,
      codigoIgss: null,
      desde: null,
      hasta: null,
      dias: null,
      pestana: "procesos",
      pagina: 1,
      ventana: 0,
    });
  });

  it("entiende los enlaces de la ficha y del detalle", () => {
    expect(
      filtros(
        "unidad=6-1&rubro=Salud+e+insumos+hospitalarios&codigo_igss=10403",
      ),
    ).toMatchObject({
      unidad: "6-1",
      rubro: "Salud e insumos hospitalarios",
      codigoIgss: "10403",
    });
  });

  it.each([
    ["codigo_igss=abc", "El código IGSS va en números, como 10403"],
    ["desde=2026-13", "El mes desde va como año y mes, por ejemplo 2026-11"],
    [
      "desde=2026-11&hasta=2026-07",
      "El mes desde no puede ser posterior al mes hasta",
    ],
    ["pestana=otra", "La pestaña “otra” no existe"],
    ["dias=3-9", "Revisa el tramo de días"],
    [`pagina=${MAX_PAGINA + 1}`, `La página va de la 1 a la ${MAX_PAGINA}`],
    ["pagina=1e1", `La página va de la 1 a la ${MAX_PAGINA}`],
    ["pagina=0x10", `La página va de la 1 a la ${MAX_PAGINA}`],
    ["pagina=0", `La página va de la 1 a la ${MAX_PAGINA}`],
    ["pagina=2.0", `La página va de la 1 a la ${MAX_PAGINA}`],
    ["unidad=6-1&unidad=6-2", "El enlace trae dos veces la unidad"],
    ["proveedor=a%20b", "Revisa el proveedor"],
    ["q=a%00b", "Revisa la pregunta"],
  ])("%s: error legible", (search, mensaje) => {
    const leido = leerAnalisis(new URLSearchParams(search));
    expect(leido.ok).toBe(false);
    expect(leido.ok ? "" : leido.error).toContain(mensaje);
  });

  it("consultaAnalisis quita y cambia filtros sin la pestaña ni página por defecto", () => {
    const f = filtros("unidad=6-1&rubro=Salud&pagina=3&dias=8-14");
    expect(consultaAnalisis(f, { rubro: null, pagina: null })).toBe(
      "unidad=6-1&dias=8-14",
    );
    expect(consultaAnalisis(f, { pestana: "unidad" })).toBe(
      "unidad=6-1&rubro=Salud&dias=8-14&pestana=unidad&pagina=3",
    );
  });

  it("tramos de una semana: 0–7, 8–14 … 64 o más", () => {
    expect(TRAMOS.map((t) => t.clave)).toEqual([
      "0-7",
      "8-14",
      "15-21",
      "22-28",
      "29-35",
      "36-42",
      "43-49",
      "50-56",
      "57-63",
      "64-mas",
    ]);
  });
});

describe("sugerencias", () => {
  const lista = [
    { valor: "52-2", nombre: "HOSPITAL GENERAL DE ACCIDENTES CEIBAL" },
    { valor: "52-17", nombre: "UNIDAD DE CONSULTA EXTERNA DE ENFERMEDADES" },
    { valor: "6-1", nombre: "HOSPITAL ROOSEVELT" },
  ];
  it("sin tildes ni mayúsculas, primero las que empiezan así", () => {
    expect(sugerir(lista, "hospital").map((o) => o.valor)).toEqual([
      "52-2",
      "6-1",
    ]);
    expect(sugerir(lista, "enfermedádes").map((o) => o.valor)).toEqual([
      "52-17",
    ]);
    expect(sugerir(lista, "52-17").map((o) => o.valor)).toEqual(["52-17"]);
    expect(sugerir(lista, "  ")).toEqual([]);
  });
});

// Entidad … Adjudicado, después de Unidad.
const RESTO =
  ',MUNI,Quiché,Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b),,2026-11-02 09:00,2026-11-05 08:01,2026-11-16 10:00,620015K | 0123,"PROVEEDOR UNO | PROVEEDOR DOS, S.A.",11,2,1000.00,2000.50,1000.00,,';
const LINEA_1 =
  "Fuente: datos abiertos OCDS de Guatecompras. Incluye todos los procesos adjudicados que cumplen los filtros, tengan o no cierre de ofertas deducido. Días en evaluación queda vacío cuando no hay cierre deducido. Adjudicado es el monto publicado en Guatecompras; no confirma que se haya pagado (eso está en SICOIN). Radar no lee documentos PDF (bases, actas, facturas).";

describe("sin resultados", () => {
  it("palabras sueltas: sin signos ni OR, sin repetir", () => {
    expect(palabrasDe("¿Cuánto tarda el IGSS en adjudicar?")).toEqual([
      "Cuánto",
      "tarda",
      "el",
      "IGSS",
      "en",
      "adjudicar",
    ]);
    expect(palabrasDe('"guante descartable" OR guante -látex')).toEqual([
      "guante",
      "descartable",
      "látex",
    ]);
  });

  it("solo se prueban solas las de 3 letras o más que no son solo números", () => {
    expect(
      palabrasParaProbar("¿Cuánto tarda el IGSS en 2026 adjudicar 10 sillas?"),
    ).toEqual(["Cuánto", "tarda", "IGSS", "adjudicar", "sillas"]);
  });

  it("el aviso de corte dice qué cuenta: procesos o compras", () => {
    const meta = {
      corte: "24 nov 2026",
      filtros: "ninguno",
      total: 9,
      procesos: 2,
    };
    expect(encabezadoCsv(["a"], meta)).toContain(
      "Se incluyen los primeros 2 de 9 procesos",
    );
    expect(encabezadoCsv(["a"], meta, "", "compras")).toContain(
      "Se incluyen las primeras 2 de 9 compras",
    );
  });

  const entidades = [
    {
      valor: "2342855",
      nombre: "INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL -IGSS-",
    },
    { valor: "2318024", nombre: "MINISTERIO DE SALUD PÚBLICA" },
    { valor: "3225399", nombre: "MINISTERIO DE EDUCACIÓN" },
  ];

  it("una sigla o palabra de una sola entidad la ofrece", () => {
    expect(entidadEnPalabras(["cuánto", "igss"], entidades)).toEqual({
      ...entidades[0],
      sigla: "IGSS",
    });
    expect(entidadEnPalabras(["salud"], entidades)).toEqual({
      ...entidades[1],
      sigla: null,
    });
    // De dos entidades, palabras vacías o partes de palabra: ninguna.
    expect(entidadEnPalabras(["ministerio", "de", "segur"], entidades)).toBe(
      null,
    );
  });
});

describe("NIT del proveedor", () => {
  it("quita solo el prefijo GT-NIT-: conserva la K y el cero inicial", () => {
    expect(nitSinPrefijo("GT-NIT-620015K")).toBe("620015K");
    expect(nitSinPrefijo("GT-NIT-0123")).toBe("0123");
    expect(nitSinPrefijo("GT-GCID-77")).toBe("GT-GCID-77");
    expect(nitSinPrefijo(null)).toBeNull();
  });
});

describe("formato del CSV", () => {
  it("por proceso si no se dice; adjudicacion; otro valor da error legible", () => {
    expect(leerFormatoCsv(new URLSearchParams())).toEqual({
      ok: true,
      por: "proceso",
    });
    expect(leerFormatoCsv(new URLSearchParams("por=adjudicacion"))).toEqual({
      ok: true,
      por: "adjudicacion",
    });
    expect(leerFormatoCsv(new URLSearchParams("por=otra-cosa"))).toEqual({
      ok: false,
      error: "El formato de CSV “otra-cosa” no existe",
    });
    expect(
      leerFormatoCsv(new URLSearchParams("por=proceso&por=proceso")).ok,
    ).toBe(false);
  });
});

describe("CSV", () => {
  const fila = {
    nog: "31219187",
    ocid: "ocds-xqjsxa-31219187",
    tipoNumero: "NOG",
    titulo:
      'COMPRA DIRECTA DE MOTOR SUMERGIBLE DE 6" 60 HP 3F 460V, PARA EL POZO MECANICO',
    estado: "Adjudicado",
    unidad: "MUNICIPALIDAD",
    entidad: "MUNI",
    departamento: "Quiché",
    modalidad: "Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)",
    codigoIgss: null,
    publicado: "2026-11-02T15:00:00.000Z",
    cierre: "2026-11-05T14:01:00.000Z",
    adjudicacion: "2026-11-16T16:00:00.000Z",
    proveedores: [
      { id: "GT-NIT-620015K", nombre: "PROVEEDOR UNO" },
      { id: "GT-NIT-0123", nombre: "PROVEEDOR DOS, S.A." },
    ],
    diasEvaluacion: 11,
    ofertas: 2,
    ofertaMinGtq: "1000.00",
    ofertaMaxGtq: "2000.50",
    montoGtq: "1000.00",
    grupoMismoDia: null,
    grupo7Dias: null,
  };

  it("BOM, dos líneas de metadatos, encabezado y comillas escapadas", () => {
    const csv = aCsv([fila], {
      corte: "24 de noviembre de 2026",
      filtros: "Unidad = Hospital, General",
      total: 1,
    });
    expect(csv.startsWith("﻿")).toBe(true);
    const lineas = csv.slice(1).split("\r\n");
    expect(lineas[0]).toBe(
      `"# Radar Guatecompras. Datos al 24 de noviembre de 2026. ${LINEA_1}"`,
    );
    expect(lineas[1]).toBe('"# Filtros: Unidad = Hospital, General"');
    expect(lineas[2]?.split(",").slice(0, 3)).toEqual([
      "Número",
      "Tipo",
      "ocid",
    ]);
    expect(lineas[3]).toBe(
      '31219187,NOG,ocds-xqjsxa-31219187,"COMPRA DIRECTA DE MOTOR SUMERGIBLE DE 6"" 60 HP 3F 460V, PARA EL POZO MECANICO",Adjudicado,MUNICIPALIDAD' +
        RESTO,
    );
    expect(lineas.at(-1)).toBe("");
  });

  it("texto que parece fórmula lleva apóstrofo; los números no", () => {
    const csv = aCsv(
      [
        { ...fila, titulo: '=HYPERLINK("http://x","clic")' },
        { ...fila, titulo: "-cloro", unidad: "@unidad", estado: "+Adjudicado" },
        { ...fila, titulo: "TAB", estado: "\tVigente", unidad: "\rRETORNO" },
      ],
      { corte: "hoy", filtros: "ninguno", total: 3 },
    );
    const filas = csv.slice(1).split("\r\n").slice(3);
    expect(filas[0]).toBe(
      `31219187,NOG,ocds-xqjsxa-31219187,"'=HYPERLINK(""http://x"",""clic"")",Adjudicado,MUNICIPALIDAD${RESTO}`,
    );
    expect(filas[1]).toBe(
      `31219187,NOG,ocds-xqjsxa-31219187,'-cloro,'+Adjudicado,'@unidad${RESTO}`,
    );
    // El título se recorta (limpiarTitulo); estado y unidad conservan el
    // carácter y llevan apóstrofo.
    expect(filas[2]).toBe(
      "31219187,NOG,ocds-xqjsxa-31219187,TAB,'\tVigente,\"'\rRETORNO\"" + RESTO,
    );
  });

  it("quita los <br /> del título sin cambiar mayúsculas", () => {
    const csv = aCsv(
      [{ ...fila, titulo: "INSULINA 100 U/ML VIAL <br />10 ML" }],
      { corte: "hoy", filtros: "ninguno", total: 1 },
    );
    expect(csv.split("\r\n")[3]?.split(",")[3]).toBe(
      "INSULINA 100 U/ML VIAL 10 ML",
    );
  });

  it("una hora que termina en punto no lo repite; un NPG se rotula NPG", () => {
    const csv = aCsv([{ ...fila, tipoNumero: "NPG" }], {
      corte: "24 de noviembre de 2026 a las 3:20 a. m.",
      filtros: "ninguno",
      total: 1,
    });
    const lineas = csv.slice(1).split("\r\n");
    expect(lineas[0]).toBe(
      `"# Radar Guatecompras. Datos al 24 de noviembre de 2026 a las 3:20 a. m. ${LINEA_1}"`,
    );
    expect(lineas[3]?.startsWith("31219187,NPG,")).toBe(true);
  });

  it("si se corta, lo dice en la primera línea", () => {
    const csv = aCsv([fila], {
      corte: "hoy",
      filtros: "ninguno",
      total: 12_345,
    });
    expect(csv.split("\r\n")[0]).toContain(
      "Se incluyen los primeros 1 de 12,345 procesos",
    );
  });
});

describe.skipIf(databaseUrl === undefined)(
  "análisis con el fixture real",
  () => {
    let pool: Pool;

    beforeAll(async () => {
      const url = await crearBaseConFixture(
        databaseUrl!,
        "radar_analisis_test",
      );
      pool = new Pool({ connectionString: url });
      vaciarCacheOpcionesAnalisis();
    }, 120_000);

    afterAll(async () => {
      await pool?.end();
    });

    /** Universo calculado por otro camino: awards en vez de las columnas de 0008. */
    async function diasIndependientes(where = "true"): Promise<number[]> {
      const { rows } = await pool.query<{ dias: number }>(`
        SELECT t.dias_evaluacion AS dias FROM tenders AS t
        WHERE t.dias_evaluacion IS NOT NULL AND ${where}
          AND EXISTS (SELECT 1 FROM awards AS a WHERE a.nog = t.nog
            AND a.status_detail IS DISTINCT FROM 'Inhabilitado')
      `);
      return rows.map((r) => r.dias);
    }

    it("adjudicado y monto de la carga coinciden con awards y con el relleno de 0008", async () => {
      const { rows } = await pool.query<{ iguales: boolean; n: number }>(`
        SELECT
          bool_and(
            t.adjudicado = (a.nog IS NOT NULL)
            AND t.monto_adjudicado_gtq IS NOT DISTINCT FROM a.monto
          ) AS iguales,
          count(*) FILTER (WHERE t.adjudicado)::int AS n
        FROM tenders AS t
        LEFT JOIN (
          SELECT nog, sum(amount_gtq) AS monto FROM awards
          WHERE status_detail IS DISTINCT FROM 'Inhabilitado' GROUP BY nog
        ) AS a ON a.nog = t.nog
      `);
      expect(rows[0]).toMatchObject({ iguales: true });
      expect(rows[0]?.n).toBeGreaterThan(5);
      const migracion = readFileSync(
        new URL(
          "../../etl/migrations/0008_analisis_explorar.sql",
          import.meta.url,
        ),
        "utf8",
      );
      expect(migracion).toContain(
        "WHERE status_detail IS DISTINCT FROM 'Inhabilitado'",
      );
    });

    it("mediana, p25 y p75 de días coinciden con un cálculo independiente", async () => {
      const resumen = await resumenAnalisis(pool, filtros());
      const dias = await diasIndependientes();
      expect(resumen.n).toBe(dias.length);
      expect(dias.length).toBeGreaterThanOrEqual(5);
      expect(resumen.dias.mediana).toBeCloseTo(percentil(dias, 0.5), 6);
      expect(resumen.dias.p25).toBeCloseTo(percentil(dias, 0.25), 6);
      expect(resumen.dias.p75).toBeCloseTo(percentil(dias, 0.75), 6);
      expect(resumen.dias.minimo).toBe(Math.min(...dias));
      expect(resumen.dias.maximo).toBe(Math.max(...dias));
    });

    it("los conteos por pestaña suman lo mismo que el total", async () => {
      const f = filtros();
      const resumen = await resumenAnalisis(pool, f);
      const { total } = await procesosAnalisis(pool, f, 1);
      expect(total).toBe(resumen.n);
      const histograma = await histogramaDias(pool, f);
      expect(histograma.reduce((s, b) => s + b.n, 0)).toBe(resumen.n);
      for (const por of ["unidad", "producto"] as const) {
        const g = await agruparPor(pool, f, por, 1000);
        expect(g.total).toBe(resumen.grupos[por]);
        // La unidad trae su entidad; el producto no tiene una sola.
        expect(
          g.grupos.every((x) => (x.entidad !== null) === (por === "unidad")),
        ).toBe(true);
        expect(g.grupos).toHaveLength(g.total);
        expect(g.grupos.reduce((s, x) => s + x.n, 0) + g.sinGrupo).toBe(
          resumen.n,
        );
      }
      const prov = await agruparPor(pool, f, "proveedor", 1000);
      expect(prov.total).toBe(resumen.grupos.proveedor);
      // Un proceso con lotes puede tener varios proveedores: suma al menos n.
      expect(
        prov.grupos.reduce((s, x) => s + x.n, 0) + prov.sinGrupo,
      ).toBeGreaterThanOrEqual(resumen.n);
      expect(prov.grupos[0]?.ofertasPresentadas).toBeGreaterThan(0);
    });

    it("tramo de días: la tabla trae solo los procesos de ese tramo", async () => {
      const histograma = await histogramaDias(pool, filtros());
      const tramo = histograma.find((b) => b.n > 0 && b.tramo.desde > 0);
      expect(tramo).toBeDefined();
      const { total, filas } = await procesosAnalisis(
        pool,
        filtros(`dias=${tramo!.tramo.clave}`),
        100,
      );
      expect(total).toBe(tramo!.n);
      for (const fila of filas) {
        expect(fila.diasEvaluacion).toBeGreaterThanOrEqual(tramo!.tramo.desde);
        expect(fila.diasEvaluacion).toBeLessThanOrEqual(
          tramo!.tramo.hasta ?? 1e9,
        );
      }
    });

    it("tabla: cierre más reciente primero, con NOG, montos y ofertas en quetzales", async () => {
      const { filas } = await procesosAnalisis(pool, filtros(), 100);
      const cierres = filas.map((f) => f.cierre);
      expect(cierres).toEqual([...cierres].sort().reverse());
      const motor = filas.find((f) => f.nog === "31219187");
      expect(motor).toMatchObject({
        diasEvaluacion: 11,
        titulo: expect.stringContaining('6" 60 HP'),
      });
      for (const fila of filas) {
        expect(fila.ofertasGtq).toBeGreaterThanOrEqual(0);
      }
    });

    it("con menos de 5 procesos el resumen sale insuficiente", async () => {
      // 281-2 tiene 3 procesos adjudicados con días en evaluación.
      const f = filtros("unidad=281-2");
      const resumen = await resumenAnalisis(pool, f);
      expect(resumen.n).toBe(
        (await diasIndependientes("t.unit_gcuc = '281-2'")).length,
      );
      expect(resumen.n).toBeLessThan(5);
      expect(resumen.n).toBeGreaterThan(0);
      expect(resumen.dias.mediana).toBeNull();
      expect(resumen.dias.p25).toBeNull();
      expect(resumen.ofertas.mediana).toBeNull();
      expect(resumen.monto.mediana).toBeNull();
      expect(resumen.dias.minimo).not.toBeNull();
      expect((await procesosAnalisis(pool, f, 20)).filas).toHaveLength(
        resumen.n,
      );
    });

    it("codigo_igss=10403 devuelve solo procesos de ese código", async () => {
      // En el fixture los 12 NOG del 10403 siguen sin adjudicar: ninguno entra.
      const r10403 = await procesosAnalisis(
        pool,
        filtros("codigo_igss=10403"),
        100,
      );
      expect(r10403.filas.every((f) => f.titulo?.includes("10,403"))).toBe(
        true,
      );
      expect(r10403.total).toBe(
        (await diasIndependientes("t.codigo_igss = '10403'")).length,
      );
      // El 10578 sí tiene 6 adjudicados.
      const r10578 = await procesosAnalisis(
        pool,
        filtros("codigo_igss=10578"),
        100,
      );
      expect(r10578.total).toBe(6);
      expect(r10578.filas.every((f) => /10,?578/.test(f.titulo ?? ""))).toBe(
        true,
      );
      const producto = await agruparPor(
        pool,
        filtros("codigo_igss=10578"),
        "producto",
        10,
      );
      expect(producto.grupos).toEqual([
        expect.objectContaining({
          clave: "10578",
          n: 6,
          dias: expect.any(Number),
        }),
      ]);
    });

    it("entidad, modalidad, rubro y proveedor filtran", async () => {
      const igss = filtros(
        "entidad=2342855&modalidad=Compra+Directa+con+Oferta+Electr%C3%B3nica+%28Art.+43+LCE+Inciso+b%29&rubro=Salud+e+insumos+hospitalarios",
      );
      const resumen = await resumenAnalisis(pool, igss);
      expect(resumen.n).toBe(
        (
          await diasIndependientes(
            `t.buyer_nit = '2342855' AND t.method_detail LIKE 'Compra Directa con Oferta%'
             AND t.categoria_aprox = 'Salud e insumos hospitalarios'`,
          )
        ).length,
      );
      const prov = await agruparPor(pool, filtros(), "proveedor", 1);
      const clave = prov.grupos[0]?.clave ?? "";
      const conProveedor = await resumenAnalisis(
        pool,
        filtros(`proveedor=${encodeURIComponent(clave)}`),
      );
      expect(conProveedor.n).toBe(prov.grupos[0]?.n);
      expect(conProveedor.grupos.proveedor).toBeGreaterThanOrEqual(1);
    });

    it("periodo fuera de lo cargado: sin procesos; q con solo palabras comunes: vacía", async () => {
      expect((await resumenAnalisis(pool, filtros("hasta=2025-12"))).n).toBe(0);
      expect(
        (await resumenAnalisis(pool, filtros("desde=2026-11"))).n,
      ).toBeGreaterThan(0);
      expect(
        (await resumenAnalisis(pool, filtros("q=de+la+para"))).consultaVacia,
      ).toBe(true);
      const motor = await procesosAnalisis(
        pool,
        filtros("q=motor+sumergible"),
        20,
      );
      expect(motor.filas.map((f) => f.nog)).toContain("31219187");
    });

    it("opciones de los filtros, con nombres y los meses cargados", async () => {
      const opciones = await opcionesAnalisis(pool);
      expect(opciones.meses).toEqual(["2026-11"]);
      expect(opciones.entidades).toContainEqual({
        valor: "2342855",
        nombre: "INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL -IGSS-",
      });
      expect(opciones.unidades.find((u) => u.valor === "6-1")?.nombre).toEqual(
        expect.any(String),
      );
      expect(opciones.proveedores.length).toBeGreaterThan(5);
      expect(opciones.rubros).toContain("Salud e insumos hospitalarios");
      // En caché: la segunda vez no va a la base.
      expect(await opcionesAnalisis({} as Pool)).toBe(opciones);
    });

    it("la bandeja pide solo los rubros y las unidades elegidas, con los mismos nombres", async () => {
      const todas = await opcionesAnalisis(pool);
      const consultas: string[] = [];
      const db = {
        query: (sql: string, valores?: unknown[]) => {
          consultas.push(sql);
          return pool.query(sql, valores);
        },
      } as unknown as Pool;
      // Al revés de la lista: el orden es el pedido, no el alfabético.
      const pedidas = [...todas.unidades].reverse();
      expect(pedidas.length).toBeGreaterThan(5);
      const ahora = Date.now();
      expect(
        await opcionesDeBandeja(
          db,
          [...pedidas.map((u) => u.valor), "no-existe"],
          ahora,
        ),
      ).toEqual({
        rubros: todas.rubros,
        unidades: [...pedidas, { valor: "no-existe", nombre: "no-existe" }],
      });
      expect(consultas).toEqual([
        SQL_OPCIONES.rubros,
        expect.stringContaining("unnest"),
      ]);
      expect(consultas.join()).not.toMatch(/awards|buyer/);

      // Rubros en caché 10 minutos: sin unidades no va a la base.
      const sinBase = {} as Pool;
      const casi = ahora + 10 * 60 * 1000 - 1;
      expect(await opcionesDeBandeja(sinBase, [], casi)).toEqual({
        rubros: todas.rubros,
        unidades: [],
      });
      await expect(opcionesDeBandeja(sinBase, [], casi + 1)).rejects.toThrow();
      vaciarCacheOpcionesAnalisis();
      await expect(opcionesDeBandeja(sinBase, [], ahora)).rejects.toThrow();
    });

    it("sin resultados: ofrece las palabras que sí dan procesos; el ejemplo del Inicio da", async () => {
      const f = filtros("q=guantes+jeringas");
      expect((await resumenAnalisis(pool, f)).n).toBe(0);
      // En el fixture «guantes» no tiene procesos adjudicados: solo «jeringas».
      expect(await palabrasConResultados(pool, f)).toEqual([
        { palabra: "jeringas", n: 1 },
      ]);
      const pregunta = filtros(
        `q=${encodeURIComponent("¿Cuánto tarda el IGSS en adjudicar?")}`,
      );
      expect((await resumenAnalisis(pool, pregunta)).n).toBe(0);
      expect(await palabrasConResultados(pool, pregunta)).toEqual([
        { palabra: "IGSS", n: expect.any(Number) },
      ]);
      expect(
        entidadEnPalabras(
          palabrasDe(pregunta.q ?? ""),
          (await opcionesAnalisis(pool)).entidades,
        ),
      ).toMatchObject({ valor: "2342855", sigla: "IGSS" });
      // Cuenta con los demás filtros: fuera de lo cargado, ninguna.
      expect(
        await palabrasConResultados(
          pool,
          filtros("q=guantes+jeringas&hasta=2025-12"),
        ),
      ).toEqual([]);
      // Unión con OR (EJEMPLO_OR en Explorar.tsx).
      expect(
        (await resumenAnalisis(pool, filtros("q=guantes+OR+jeringas"))).n,
      ).toBeGreaterThan(0);
    });

    it("las cuentas por palabra van por índice, sin leer tenders entera", async () => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SET LOCAL enable_seqscan = off");
        const { rows } = await client.query<{ "QUERY PLAN": string }>(
          `EXPLAIN ${SQL_PALABRAS}`,
          [["guantes", "jeringas", "igss"], ...Array(9).fill(null)],
        );
        const plan = rows.map((r) => r["QUERY PLAN"]).join("\n");
        expect(plan).not.toMatch(/Seq Scan/);
        expect(plan).toMatch(/tenders_search_idx|tenders_analisis_idx/);
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
    });

    it("el ejemplo de la ayuda (OR) da la unión de las búsquedas sueltas", async () => {
      const nogs = async (q: string) =>
        new Set(
          (
            await procesosAnalisis(
              pool,
              filtros(`q=${encodeURIComponent(q)}`),
              1000,
            )
          ).filas.map((f) => f.nog),
        );
      const union = async (palabras: string[]) =>
        new Set((await Promise.all(palabras.map(nogs))).flatMap((s) => [...s]));
      // El ejemplo de Explorar. En el fixture solo «jeringas» tiene procesos.
      const ejemplo = await union(["guantes", "mascarillas", "jeringas"]);
      expect(ejemplo.size).toBeGreaterThan(0);
      expect(await nogs("guantes OR mascarillas OR jeringas")).toEqual(ejemplo);
      // Con palabras que sí traen varios procesos cada una.
      const varias = await union(["mantenimiento", "combustible", "servicio"]);
      expect(varias.size).toBe(4); // 3 + 2 + 1, con procesos en común
      expect(await nogs("mantenimiento OR combustible OR servicio")).toEqual(
        varias,
      );
    });
  },
);
