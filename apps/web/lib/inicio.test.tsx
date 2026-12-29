import { readFileSync } from "node:fs";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import { text } from "node:stream/consumers";
import { TRAMOS } from "@radar-guatecompras/core/analisis";
import type {
  CompraAbierta,
  DetalleOportunidad,
} from "@radar-guatecompras/core/oportunidades";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";

/**
 * Fuera de Next no hay caché incremental: este doble guarda el resultado por
 * clave como unstable_cache (no guarda errores) y anota sus opciones.
 */
const cache = vi.hoisted(() => ({
  opciones: new Map<string, unknown>(),
  guardado: new Map<string, Promise<unknown>>(),
}));

vi.mock("next/cache", () => ({
  unstable_cache:
    (
      fn: (...args: unknown[]) => Promise<unknown>,
      partes: string[],
      opciones: unknown,
    ) =>
    (...args: unknown[]) => {
      cache.opciones.set(partes[0]!, opciones);
      const clave = JSON.stringify([partes, args]);
      const previo = cache.guardado.get(clave);
      if (previo !== undefined) {
        return previo;
      }
      const nuevo = fn(...args).catch((error: unknown) => {
        cache.guardado.delete(clave);
        throw error;
      });
      cache.guardado.set(clave, nuevo);
      return nuevo;
    },
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import PaginaInicio from "@/app/(v4)/page";
import { BandaCifras } from "@/components/v4/inicio/Cifras";
import { HERRAMIENTAS, INSTALACION } from "@/components/v4/inicio/Formas";
import { cerrarPool, obtenerPool } from "./db";
import {
  elegirEjemplo,
  leerCifrasDelDia,
  leerCifrasInicio,
  type CifrasDelDia,
} from "./inicio";

/** Con lo que llega después (Suspense), sin los comentarios de React. */
async function pintar(pagina: ReactNode = PaginaInicio()): Promise<string> {
  const { prelude } = await prerenderToNodeStream(await pagina);
  return (await text(prelude)).replaceAll(/<!--.*?-->/g, "");
}

describe("concurso de ejemplo", () => {
  const AHORA = new Date("2026-11-24T12:00:00-06:00");

  type Cambios = {
    n?: number;
    p25?: string;
    p75?: string;
    base?: "producto" | "unidad_rubro";
  } & Partial<Omit<CompraAbierta, "parecidas">>;

  const compra = (
    nog: string,
    {
      n = 21,
      p25 = "20000",
      p75 = "60000",
      base = "unidad_rubro",
      ...resto
    }: Cambios = {},
  ) =>
    ({
      nog,
      modalidad: "Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)",
      casiIguales: 0,
      cierrePublicado: "2026-12-04T15:00:00.000Z",
      parecidas: { n, p25, p75, base },
      ...resto,
    }) as CompraAbierta;

  const detalle = (dias = 12, ofertas = 12) =>
    ({
      meses: 5,
      ficha: { items: [] as DetalleOportunidad["ficha"]["items"] },
      parecidas: { diasEvaluacion: { n: dias }, ofertas: { n: ofertas } },
    }) as DetalleOportunidad;

  const elegir = async (
    compras: CompraAbierta[],
    detalles: Record<string, DetalleOportunidad | null> = {},
  ) => {
    const pedidos: string[] = [];
    const ejemplo = await elegirEjemplo(compras, AHORA, async (nog) => {
      pedidos.push(nog);
      return nog in detalles ? detalles[nog]! : detalle();
    });
    return { nog: ejemplo?.compra.nog ?? null, pedidos };
  };

  it.each<[string, Cambios]>([
    ["cierra en 2027", { cierrePublicado: "2027-07-28T15:00:00.000Z" }],
    ["ya cerró", { cierrePublicado: "2026-11-24T17:00:00.000Z" }],
    ["cierra en menos de 3 días", { cierrePublicado: "2026-11-26T15:00:00Z" }],
    ["no publica el cierre", { cierrePublicado: null }],
    ["es de un grupo de casi iguales", { casiIguales: 4 }],
    ["montos casi idénticos", { p25: "50000", p75: "59999" }],
    ["pocas parecidas", { n: 11 }],
    ["demasiadas parecidas", { n: 81 }],
    ["licitación", { modalidad: "Licitación Pública (Art. 17 LCE)" }],
  ])("descarta: %s", async (_, cambios) => {
    expect(await elegir([compra("1", cambios), compra("2")])).toEqual({
      nog: "2",
      pedidos: ["2"],
    });
  });

  it("escoge la más reciente, primero entre las de la misma descripción", async () => {
    expect((await elegir([compra("1"), compra("2")])).nog).toBe("1");
    expect(
      (await elegir([compra("1"), compra("2", { base: "producto" })])).nog,
    ).toBe("2");
  });

  it("pide el detalle de a uno, hasta cinco, y exige días y ofertas", async () => {
    const compras = ["1", "2", "3", "4", "5", "6"].map((nog) => compra(nog));
    expect(
      await elegir(compras, { 1: detalle(4), 2: detalle(12, 4), 3: null }),
    ).toEqual({ nog: "4", pedidos: ["1", "2", "3", "4"] });
    // Ninguno de los cinco sirve: el respaldo es el más reciente.
    const malos = Object.fromEntries(
      compras.map((c) => [c.nog, detalle(4)] as const),
    );
    expect(await elegir(compras, malos)).toEqual({
      nog: "1",
      pedidos: ["1", "2", "3", "4", "5", "1"],
    });
  });

  it("usa el respaldo: cierre futuro y 5 parecidas o más", async () => {
    expect(
      (
        await elegir([
          compra("1", { n: 4 }),
          compra("2", { n: 9, cierrePublicado: "2026-11-24T17:00:00.000Z" }),
          compra("3", { n: 9, casiIguales: 3 }),
          compra("4", { n: 5, cierrePublicado: "2027-07-28T15:00:00.000Z" }),
        ])
      ).nog,
    ).toBe("4");
  });

  it("sin ninguna que sirva no hay ejemplo", async () => {
    expect((await elegir([])).nog).toBeNull();
    expect(
      (
        await elegir([
          compra("1", { n: 4 }),
          compra("2", { parecidas: null } as never),
        ])
      ).nog,
    ).toBeNull();
  });
});

// Las semanas del fixture tienen a lo más dos cifras: el corto no se ve ahí.
it("cada barra lleva su número, completo y corto, y el lector oye solo la lista", async () => {
  const conteos = [52431, 30118, 10000, 9960, 1204, 2000, 999, 40, 0, 1];
  const cifra = { n: 5, mediana: 9, p25: 5, p75: 12 };
  const html = await pintar(
    BandaCifras({
      abiertas: 1,
      cifras: Promise.resolve({
        resumen: {
          n: 5,
          dias: cifra,
          ofertas: cifra,
          monto: cifra,
          grupos: { unidad: 1, proveedor: 1, producto: 1 },
        },
        histograma: conteos.map((n, i) => ({ tramo: TRAMOS[i]!, n })),
        meses: [],
      } as unknown as CifrasDelDia),
    }),
  );
  const numeros = html.matchAll(
    /<b aria-hidden="true">(<em>mediana<\/em>)?<span class="largo">([^<]+)<\/span><span class="corto">([^<]+)<\/span><\/b>/g,
  );
  expect(
    [...numeros].map(([, med, ...n]) => (med ? ["mediana", ...n] : n)),
  ).toEqual([
    ["52,431", "52k"],
    ["mediana", "30,118", "30k"],
    ["10,000", "10k"],
    ["9,960", "10k"],
    ["1,204", "1.2k"],
    ["2,000", "2k"],
    ["999", "999"],
    ["40", "40"],
    ["0", "0"],
    ["1", "1"],
  ]);
  expect(html).toContain(
    'role="img" aria-label="Procesos por días de espera: 0 a 7, 52,431; 8 a 14, 30,118 (incluye la mediana); 15 a 21, 10,000;',
  );
});

it("la instalación y las herramientas son las del README del MCP", () => {
  const readme = readFileSync(
    new URL("../../../packages/mcp/README.md", import.meta.url),
    "utf8",
  ).replaceAll("\r\n", "\n");
  for (const { codigo } of INSTALACION) {
    expect(readme).toContain(`\n${codigo}\n`);
  }
  const enReadme = [...readme.matchAll(/^\| `(\w+)`/gm)].map((m) => m[1]);
  expect(HERRAMIENTAS).toEqual(enReadme);
});

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(databaseUrl === undefined)("Inicio en caché", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = await crearBaseConFixture(
      databaseUrl!,
      "radar_inicio_test",
    );
    process.env.RADAR_AHORA = "2026-11-24T12:00:00-06:00";
    // Como en e2e/sembrar.ts: con las seis parecidas de la 52-154 hay ejemplo.
    await obtenerPool().query(
      `UPDATE tenders SET unit_gcuc = '52-154',
         categoria_aprox = 'Salud e insumos hospitalarios',
         tender_end = '2026-12-02T09:00:00-06:00'
       WHERE nog = 29870968`,
    );
  }, 120_000);

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    await cerrarPool();
    process.env.DATABASE_URL = databaseUrl;
    delete process.env.RADAR_AHORA;
  });

  it("si la base falla, quedan el buscador, las pestañas y los enlaces", async () => {
    vi.spyOn(obtenerPool(), "query").mockRejectedValue(new Error("caída"));
    const html = await pintar();
    expect(html).toContain("Encuentra dónde venderle al Estado");
    expect(html).toContain('action="/oportunidades"');
    expect(html).not.toContain("concursos abiertos hoy");
    expect(html).toContain("Ver los concursos abiertos");
    for (const id of ["proveedores", "analistas", "mcp"]) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain('href="/analisis"');
    // Ni la tarjeta, ni la banda, ni cifras a medias.
    expect(html).not.toContain("Ver el concurso<");
    expect(html).not.toContain("en cifras que puedes comparar");
    expect(html).not.toContain("in-conv");
    expect(html).not.toMatch(/undefined|NaN|null/);
  });

  it("si solo fallan las cifras del día, el conteo y el buscador siguen", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const pool = obtenerPool();
    const consultar = pool.query.bind(pool) as (...a: unknown[]) => unknown;
    vi.spyOn(pool, "query").mockImplementation(((...a: unknown[]) =>
      JSON.stringify(a[0]).includes("::float8 END")
        ? Promise.reject(new Error("tardó"))
        : consultar(...a)) as never);
    const html = await pintar();
    expect(html).toMatch(/\d+ concursos abiertos hoy/);
    expect(html).not.toContain("en cifras que puedes comparar");
    expect(html).not.toContain("Ver el concurso<");
  });

  it("dos renders seguidos consultan la base una sola vez", async () => {
    const consultas = vi.spyOn(obtenerPool(), "query");
    const primero = await pintar();
    const hechas = consultas.mock.calls.length;
    expect(hechas).toBeGreaterThan(0);
    expect(primero).toMatch(/Ver los \d+ concursos abiertos/);
    expect(primero).toContain("en cifras que puedes comparar");
    // «Qué buscas»: Enter del teclado virtual dice «buscar» y el campo no
    // cambia de tipo (type="search" cambia su aspecto en Safari y Chrome).
    const inicioQ = primero.lastIndexOf("<", primero.indexOf('id="q"'));
    const q = primero.slice(inicioQ, primero.indexOf(">", inicioQ) + 1);
    expect(q.startsWith("<input")).toBe(true);
    expect(q).toContain('enterKeyHint="search"');
    expect(q).not.toContain("type=");
    expect(await pintar()).toBe(primero);
    expect(consultas.mock.calls.length).toBe(hechas);
    expect(cache.opciones.get("inicio-cifras-v7")).toEqual({
      revalidate: 600,
      tags: ["inicio"],
    });
    expect(cache.opciones.get("inicio-cifras-del-dia")).toEqual({
      revalidate: 86_400,
      tags: ["inicio"],
    });
  });

  it("el ejemplo es el mismo en la tarjeta, las ofertas y el asistente", async () => {
    const html = await pintar();
    expect(html).toContain('href="/oportunidades/29870968"');
    expect(html).toContain("Mediana de 6 compras parecidas");
    expect(
      html.match(/6 compras de esta unidad y del mismo rubro/g),
    ).toHaveLength(2);
    expect(html).toContain("ver_oportunidad(nog: &quot;29870968&quot;)");
    expect(html).toContain("consultaConcurso.aspx?nog=29870968");
    expect(html).not.toContain("mismo producto");
  });

  it("ofrece el aviso por correo solo con las alertas encendidas", async () => {
    vi.stubEnv("ALERTAS_ABIERTAS", undefined);
    const sin = await pintar();
    expect(sin).not.toContain("¿Prefieres que te avisemos?");
    expect(sin).not.toContain("Un correo cuando se publique");
    vi.stubEnv("ALERTAS_ABIERTAS", "1");
    const html = await pintar();
    expect(html).toContain("¿Prefieres que te avisemos?");
    expect(html).toContain("Un correo cuando se publique");
    expect(html).toContain('href="/oportunidades/alerta"');
  });

  it("a los 10 minutos vuelve a contar: una compra cerrada no se queda", async () => {
    const abiertas = async () =>
      Number(/Ver los (\d+) concursos/.exec(await pintar())?.[1]);
    const antes = await abiertas();
    await obtenerPool().query(
      `UPDATE tenders SET tender_end = '2026-11-24T12:05:00-06:00'
       WHERE nog = 29956382`,
    );
    process.env.RADAR_AHORA = "2026-11-24T12:09:59-06:00";
    expect(await abiertas()).toBe(antes);
    process.env.RADAR_AHORA = "2026-11-24T12:10:00-06:00";
    expect(await abiertas()).toBe(antes - 1);
  });

  it("el ejemplo sale en cuanto cierra, sin volver a leer las cifras del día", async () => {
    process.env.RADAR_AHORA = "2026-12-02T09:00:01-06:00";
    const html = await pintar();
    expect(html).toContain("en cifras que puedes comparar");
    expect(html).not.toContain('href="/oportunidades/29870968"');
    expect(html).not.toContain("in-conv");
    process.env.RADAR_AHORA = "2026-11-24T12:00:00-06:00";
  });

  it("una carga nueva vuelve a leer las cifras del día", async () => {
    const claves = () =>
      [...cache.guardado.keys()].filter((k) => k.includes("del-dia")).length;
    const antes = claves();
    await obtenerPool().query(
      "UPDATE etl_runs SET finished_at = finished_at + interval '1 day'",
    );
    process.env.RADAR_AHORA = "2026-11-24T12:20:00-06:00";
    await pintar();
    expect(claves()).toBe(antes + 1);
  });

  // En Vercel el pool tiene una conexión: la que espera más de 10 s falla.
  it("nunca hay dos consultas a la vez, ni en el conteo ni en las del día", async () => {
    cache.guardado.clear();
    const pool = obtenerPool();
    const consultar = pool.query.bind(pool) as (...a: unknown[]) => unknown;
    let ahora = 0;
    let maximo = 0;
    const consultas = vi.spyOn(pool, "query").mockImplementation((async (
      ...a: unknown[]
    ) => {
      maximo = Math.max(maximo, ++ahora);
      try {
        return await consultar(...a);
      } finally {
        ahora--;
      }
    }) as never);
    expect(await leerCifrasInicio()).not.toBeNull();
    const delConteo = consultas.mock.calls.length;
    expect(delConteo).toBeGreaterThan(1);
    expect(maximo).toBe(1);
    expect((await leerCifrasDelDia("carga"))?.ejemplo).not.toBeNull();
    expect(consultas.mock.calls.length).toBeGreaterThan(delConteo + 1);
    expect(maximo).toBe(1);
  });

  describe("con un ejemplo por la misma descripción", () => {
    const conversacion = (html: string) =>
      /<figure class="in-conv">.*?<\/figure>/s.exec(html)?.[0];

    beforeAll(async () => {
      const pool = obtenerPool();
      await pool.query(
        "UPDATE tenders SET tender_end = NULL WHERE nog = 29870968",
      );
      await pool.query(
        `UPDATE tenders SET unit_gcuc = '52-154',
           categoria_aprox = 'Salud e insumos hospitalarios',
           tender_end = '2026-11-25T08:00:00-06:00'
         WHERE nog = 32146396`,
      );
      // Cinco compras directas de otras unidades, con un solo producto.
      await pool.query(
        `UPDATE items SET description =
           (SELECT description FROM items WHERE nog = 32146396)
         WHERE nog IN (31095348, 31098916, 31219187, 31932584, 31828140)`,
      );
    });

    beforeEach(() => cache.guardado.clear());

    it("la conversación da lo que contesta el MCP, por unidad y rubro", async () => {
      const html = await pintar();
      expect(html).toContain(
        "Según 5 compras con esta misma descripción en todo el país",
      );
      expect(html).toContain("Q82,000");
      const respuesta = conversacion(html);
      expect(respuesta).toContain("ver_oportunidad(nog: &quot;32146396&quot;)");
      expect(respuesta).toContain(
        "Según 6 compras de esta unidad y del mismo rubro",
      );
      expect(respuesta).toContain("<b>Q88,973</b>");
      expect(respuesta).toContain("<b>2 días</b>");
      expect(respuesta).not.toContain("Q82,000");
    });

    it("avisa cuántas comparadas usan otra unidad de medida que el concurso", async () => {
      const medida = (texto: string, nogs: number[]) =>
        obtenerPool().query(
          "UPDATE items SET unit_name = $1 WHERE nog = ANY ($2::bigint[])",
          [texto, nogs],
        );
      const comparadas = [31095348, 31098916, 31219187, 31932584, 31828140];
      const ver = async () => {
        cache.guardado.clear();
        return pintar();
      };
      await medida("Ampolla", [32146396, ...comparadas]);
      expect(await ver()).not.toContain("otra unidad de medida");
      await medida("Caja", [31095348]);
      expect(await ver()).toContain(
        "1 de las 5 compras usa otra unidad de medida.",
      );
      // Todas iguales entre sí, pero distintas a la del concurso.
      await medida("Caja", comparadas);
      expect(await ver()).toContain(
        "5 de las 5 compras usan otra unidad de medida.",
      );
    });

    it("con menos de 5 por unidad y rubro no hay conversación", async () => {
      await obtenerPool().query(
        "UPDATE tenders SET unit_gcuc = '6-1' WHERE nog = 32146396",
      );
      const html = await pintar();
      expect(conversacion(html)).toBeUndefined();
      expect(html).toContain("Según 5 compras con esta misma descripción");
      expect(html).toContain("Ofertas que suelen llegar");
    });
  });
});
