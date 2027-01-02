import { textoRango } from "@/lib/compras";
import {
  tramoDe,
  type FiltrosAnalisis,
} from "@radar-guatecompras/core/analisis";
import type { GrupoCercano } from "@radar-guatecompras/core/compras-cercanas";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/analisis",
  useSearchParams: () => new URLSearchParams(),
}));

const {
  avisoDeFiltros,
  avisoDePestana,
  Explorar,
  fichasDe,
  notasCsv,
  SeccionHistograma,
  TablaCercanas,
  TablaGrupos,
  TablaProcesos,
  tituloDeBusqueda,
} = await import("./Explorar");
const { Histograma, PestanasAnalisis, Pregunta } =
  await import("./ExplorarCliente");
const { UnidadDelTablero } = await import("./Tablero");

const FILTROS = {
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
  pestana: "cercanas",
  pagina: 1,
  ventana: 0,
} as FiltrosAnalisis;

const grupo = (id: string, unidad: string): GrupoCercano => ({
  id,
  ventana: 0,
  unidad: { gcuc: "6-1", nombre: unidad },
  entidad: {
    nit: "2342855",
    nombre: "INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL -IGSS-",
  },
  proveedor: { id: "GT-NIT-1", nit: "1", nombre: "PROVEEDOR 1" },
  codigoIgss: null,
  n: 2,
  sumaGtq: "174000.00",
  desde: "2026-11-17",
  hasta: "2026-11-17",
  minimoGtq: "87000.00",
  maximoGtq: "87000.00",
  medianaGtq: "87000.00",
  cerca: 2,
  compras: [
    {
      nog: "29921414",
      tipoNumero: "NOG",
      montoGtq: "87000.00",
      fecha: "2026-11-17",
      titulo: null,
    },
  ],
});

const pintar = (grupos: GrupoCercano[]) =>
  renderToStaticMarkup(
    <TablaCercanas
      filtros={FILTROS}
      tabla={{
        tipo: "cercanas",
        total: grupos.length,
        compras: 2,
        grupos,
        limite: 10,
      }}
      enlace={() => "/analisis"}
    />,
  );

describe("Compras cercanas en Explorar", () => {
  it("el aviso va bajo la introducción, antes del primer grupo", () => {
    const html = pintar([grupo("G1", "HOSPITAL GENERAL")]);
    const aviso = html.indexOf("Esto es un indicador, no una acusación");
    expect(aviso).toBeGreaterThan(html.indexOf("Compras directas de la"));
    expect(aviso).toBeLessThan(html.indexOf("<tbody"));
    expect(html.match(/Esto es un indicador/g)).toHaveLength(1);
  });

  it("la columna dice el rango, no el nombre de antes", () => {
    const html = pintar([grupo("G1", "HOSPITAL GENERAL")]);
    expect(html).toContain('<th scope="col">Entre Q85,000 y Q90,000</th>');
    expect(html).not.toMatch(/Cerca del l.mite/);
  });

  it("la tabla tiene caption para lectores de pantalla y th con scope", () => {
    const html = pintar([grupo("G1", "HOSPITAL GENERAL")]);
    expect(html).toContain('<caption class="sr">Compras cercanas</caption>');
    expect(html).not.toMatch(/<th(?=[ >])(?![^>]*scope="col")/);
  });

  it("la unidad se escribe como en el detalle: «DMP Guanagazapa»", () => {
    const html = pintar([grupo("g1", "DMP GUANAGAZAPA")]);
    expect(html).toContain("DMP Guanagazapa");
  });

  it("la entidad va bajo la unidad solo si la unidad no la repite", () => {
    const sin = pintar([grupo("G1", "HOSPITAL GENERAL")]);
    expect(sin).toContain('class="t-sm mut ent"');
    const con = pintar([
      grupo("G1", "IGSS INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL, HOSPITAL"),
    ]);
    expect(con).not.toContain('class="t-sm mut ent"');
  });
});

// Nombres reales del fixture de nov 2026.
describe("la unidad va una vez en el tablero y en la pestaña Unidad", () => {
  const enTablero = (nombre: string | null, entidad: string | null) =>
    renderToStaticMarkup(
      <UnidadDelTablero
        clave="1-1"
        nombre={nombre}
        entidad={entidad}
        href="/analisis"
      />,
    );
  const enPestana = (nombre: string | null, entidad: string | null) =>
    renderToStaticMarkup(
      <TablaGrupos
        filtros={{ ...FILTROS, pestana: "unidad" }}
        tabla={{
          tipo: "grupos",
          agrupados: {
            total: 1,
            sinGrupo: 0,
            grupos: [
              {
                clave: "1-1",
                nombre,
                entidad,
                n: 1,
                dias: null,
                ofertas: null,
                monto: null,
                ofertasPresentadas: null,
              },
            ],
          },
          limite: 10,
        }}
        enlace={() => "/analisis"}
      />,
    );

  it.each([
    [
      "MUNICIPALIDAD",
      "MUNICIPALIDAD DE SAN CRISTÓBAL CUCHO, SAN MARCOS",
      "Municipalidad de San Cristóbal Cucho, San Marcos",
    ],
    [
      "MUNICIPALIDAD DE SIPACAPA",
      "MUNICIPALIDAD DE SIPACAPA, SAN MARCOS",
      "Municipalidad de Sipacapa, San Marcos",
    ],
  ])("«%s» de «%s»", (unidad, entidad, nombre) => {
    for (const html of [
      enTablero(unidad, entidad),
      enPestana(unidad, entidad),
    ]) {
      expect(html).toContain(`<a href="/analisis">${nombre}</a>`);
      expect(html.match(/Municipalidad/g)).toHaveLength(1);
    }
  });

  it("la entidad distinta va debajo; sin nombre, el GCUC", () => {
    const igss = "INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL -IGSS-";
    for (const pintarUnidad of [enTablero, enPestana]) {
      const html = pintarUnidad("HOSPITAL GENERAL", igss);
      expect(html).toContain('<a href="/analisis">Hospital General</a>');
      expect(html).toContain(">Instituto Guatemalteco de Seguridad Social<");
      expect(pintarUnidad(null, igss)).toContain(
        '<a href="/analisis">GCUC 1-1</a>',
      );
    }
  });
});

describe("menú Descargar CSV", () => {
  it("avisa el tope antes de bajar, con el tamaño y las 2 filas de notas", () => {
    expect(notasCsv(78_412)).toEqual([
      "Trae los primeros 50,000 procesos de 78,412. Agrega filtros para bajar el resto.",
      "Pesa unos 24 MB.",
      "Las 2 primeras filas son la fecha de corte y los filtros.",
    ]);
    expect(notasCsv(10_000)).toEqual([
      "Pesa unos 4.7 MB.",
      "Las 2 primeras filas son la fecha de corte y los filtros.",
    ]);
    expect(notasCsv(50_000)[0]).not.toMatch(/^Trae/);
    expect(notasCsv(38)[0]).toBe("Pesa menos de 1 MB.");
  });

  it("dice cuántos procesos del total no cuentan las cifras", () => {
    expect(notasCsv(110_460, 104_360)[1]).toBe(
      "El total incluye 6,100 procesos sin días de evaluación, que las cifras de esta página no cuentan.",
    );
    expect(notasCsv(38, 37)[0]).toMatch(/^El total incluye 1 proceso sin/);
    // Con un tramo de días el CSV trae menos que la página: no hay nota.
    expect(notasCsv(12, 38).join()).not.toContain("El total");
  });
});

describe("sin procesos con días de evaluación", () => {
  const cifra = {
    n: 0,
    mediana: null,
    p25: null,
    p75: null,
    minimo: null,
    maximo: null,
  };
  const pagina = (
    csv: number,
    cambios: Partial<FiltrosAnalisis> = {},
    grupos: { cercanas?: number; otraVentana?: number } = {},
  ) =>
    renderToStaticMarkup(
      <Explorar
        filtros={{
          ...FILTROS,
          unidad: "148-1",
          pestana: "procesos",
          ...cambios,
        }}
        opciones={{
          entidades: [],
          unidades: [],
          modalidades: [],
          rubros: [],
          departamentos: [],
          proveedores: [],
          meses: ["2026-11"],
        }}
        resumen={{
          n: 0,
          dias: cifra,
          ofertas: cifra,
          monto: cifra,
          grupos: { unidad: 0, proveedor: 0, producto: 0 },
          consultaVacia: false,
        }}
        histograma={[]}
        tabla={
          cambios.pestana === "cercanas"
            ? {
                tipo: "cercanas",
                total: grupos.cercanas ?? 0,
                compras: 2,
                grupos: grupos.cercanas
                  ? [grupo("G1", "HOSPITAL GENERAL")]
                  : [],
                limite: 10,
              }
            : { tipo: "procesos", total: 0, filas: [], limite: 10 }
        }
        cercanas={grupos.cercanas ?? 0}
        cercanasOtraVentana={grupos.otraVentana}
        corte="24 de noviembre"
        csv={csv}
      />,
    );

  it("si el CSV trae alguno, dice cuántos y deja descargarlo", () => {
    const uno = pagina(1);
    expect(uno).toContain("Hay 1 proceso adjudicado con estos filtros");
    expect(uno).toContain('href="/analisis/csv?unidad=148-1"');
    expect(uno).not.toContain("No encontramos procesos");
    expect(pagina(1_200)).toContain("Hay 1,200 procesos adjudicados con");
  });

  it.each([
    ["procesos", "?unidad=148-1&amp;dias=8-14"],
    ["unidad", "?unidad=148-1"],
    ["proveedor", "?unidad=148-1"],
    ["producto", "?unidad=148-1"],
    ["cercanas", "?unidad=148-1"],
  ] as const)("en «%s», el menú CSV baja %s", (pestana, consulta) => {
    const html = pagina(1, { dias: "8-14", pestana });
    expect(html).toContain(`href="/analisis/csv${consulta}"`);
    expect(html).toContain(`href="/analisis/csv${consulta}&amp;por=adj`);
  });

  it("si el CSV tampoco trae nada, sigue el aviso de siempre", () => {
    const html = pagina(0);
    expect(html).toContain("No encontramos procesos con estos filtros.");
    expect(html).not.toContain("Descargar CSV");
  });

  const SELECTOR = 'aria-label="Días entre una compra y otra"';
  const PESTANAS = 'aria-label="Agrupar resultados"';

  it("sin ningún grupo, el aviso va solo: ni pestañas ni selector", () => {
    for (const pestana of ["procesos", "cercanas"] as const) {
      for (const csv of [0, 3]) {
        const html = pagina(csv, { pestana });
        expect(html).not.toContain(PESTANAS);
        expect(html).not.toContain(SELECTOR);
      }
      expect(pagina(3, { pestana })).toContain(
        "Las cifras y tablas de esta página no los cuentan. Descarga",
      );
    }
  });

  it("con grupos, Compras cercanas los muestra con su selector y su CSV", () => {
    const html = pagina(3, { pestana: "cercanas" }, { cercanas: 1 });
    expect(html).toContain("Hay 3 procesos adjudicados con estos filtros");
    expect(html).toContain(
      "no los cuentan, salvo «Compras cercanas», que no usa esos días.",
    );
    expect(html).toContain("Hospital General");
    expect(html).toContain(SELECTOR);
    expect(html).toContain('href="/analisis/csv?unidad=148-1&amp;por=grupo"');
    // Ni cifras, ni medianas, ni histograma vacíos.
    expect(html).not.toContain("Cifras principales");
    expect(html).not.toContain("mediana</span>");
  });

  it("las pestañas llevan a los grupos y de vuelta, sin el rango de días", () => {
    const ida = pagina(3, { dias: "8-14" }, { cercanas: 1 });
    expect(ida).toContain('href="/analisis?unidad=148-1&amp;pestana=cercanas"');
    expect(ida).not.toContain(SELECTOR);
    const vuelta = pagina(
      3,
      { dias: "8-14", pestana: "cercanas" },
      { cercanas: 1 },
    );
    expect(vuelta).toMatch(
      /<a class="tab"[^>]*href="\/analisis\?unidad=148-1"/,
    );
  });

  it("desde Unidad, la pestaña marcada es Procesos", () => {
    const html = pagina(3, { pestana: "unidad" }, { cercanas: 1 });
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(
      /aria-current="page"[^>]*href="\/analisis\?unidad=148-1"/,
    );
  });

  it("si solo hay grupos con la otra ventana, no se pierde la salida", () => {
    const procesos = pagina(3, {}, { otraVentana: 2 });
    expect(procesos).toContain(
      'href="/analisis?unidad=148-1&amp;pestana=cercanas&amp;ventana=7"',
    );
    const cercanas = pagina(3, { pestana: "cercanas" }, { otraVentana: 2 });
    expect(cercanas).toContain(SELECTOR);
    expect(cercanas).toContain("Con estos filtros no hay compras cercanas");
  });

  it("con grupos y sin procesos, cada pestaña dice solo lo suyo", () => {
    const cercanas = pagina(0, { pestana: "cercanas" }, { cercanas: 1 });
    expect(cercanas).toContain("Hospital General");
    expect(cercanas).not.toContain("No encontramos procesos");
    expect(cercanas).not.toContain("Descargar CSV");
    const procesos = pagina(0, {}, { cercanas: 1 });
    expect(procesos).toContain("No encontramos procesos con estos filtros.");
    expect(procesos).toContain(PESTANAS);
  });

  it("hay una sola región viva: ya está en la carga, vacía", () => {
    for (const html of [
      pagina(0),
      pagina(3, {}, { cercanas: 1 }),
      pagina(0, {}, { cercanas: 1 }),
      pagina(0, { pestana: "cercanas" }, { cercanas: 1 }),
      pagina(0, { desde: "2026-01" }),
    ]) {
      expect(html.match(/role="status"/g)).toHaveLength(1);
      expect(html).toContain('<p class="sr" role="status"></p>');
    }
  });
});

it("el número de la pestaña trae su separación desde el servidor", () => {
  const html = renderToStaticMarkup(
    <PestanasAnalisis
      pestanas={[
        {
          id: "cercanas",
          href: "/analisis",
          corta: "Cercanas",
          larga: "Compras cercanas",
          n: 3,
          activa: false,
        },
      ]}
    />,
  );
  expect(html).not.toMatch(/<a[^>]*aria-label/);
  expect(html).toContain('<span class="n">\u00a03</span>');
});

describe("aviso al cambiar de pestaña", () => {
  const decir = (
    pestana: FiltrosAnalisis["pestana"],
    total: number,
    { ventana = 0 as FiltrosAnalisis["ventana"], conDias = 1, csv = 0 } = {},
  ) => {
    const { que, cuantos } = avisoDePestana(
      { ...FILTROS, pestana, ventana },
      pestana === "procesos"
        ? { tipo: "procesos", total, filas: [], limite: 10 }
        : pestana === "cercanas"
          ? { tipo: "cercanas", total, compras: 0, grupos: [], limite: 10 }
          : {
              tipo: "grupos",
              agrupados: { total, grupos: [], sinGrupo: 0 },
              limite: 10,
            },
      conDias,
      csv,
    );
    return `${que}: ${cuantos}`;
  };

  it.each([
    ["procesos", "Procesos: ", "ningún proceso", "1 proceso", "1,200 procesos"],
    ["unidad", "Por unidad: ", "ninguna unidad", "1 unidad", "1,200 unidades"],
    [
      "proveedor",
      "Por proveedor: ",
      "ningún proveedor",
      "1 proveedor",
      "1,200 proveedores",
    ],
    [
      "producto",
      "Por producto: ",
      "ningún producto",
      "1 producto",
      "1,200 productos",
    ],
    [
      "cercanas",
      "Compras cercanas: ",
      "ningún grupo",
      "1 grupo",
      "1,200 grupos",
    ],
  ] as const)("en «%s»: cero, uno y varios", (pestana, que, cero, uno, mil) => {
    expect(decir(pestana, 0)).toBe(que + cero);
    expect(decir(pestana, 1)).toBe(que + uno);
    expect(decir(pestana, 1_200)).toBe(que + mil);
  });

  it("con la otra ventana lo dice: el mismo número también se anuncia", () => {
    expect(decir("cercanas", 4, { ventana: 7 })).toBe(
      "Compras cercanas, hasta 7 días entre una y otra: 4 grupos",
    );
  });

  it("sin días de evaluación, «Procesos» cuenta lo que dice su pestaña", () => {
    const sinDias = { conDias: 0, csv: 3 };
    expect(decir("procesos", 0, sinDias)).toBe("Procesos: 3 procesos");
    expect(decir("unidad", 0, sinDias)).toBe("Procesos: 3 procesos");
    expect(decir("cercanas", 1, sinDias)).toBe("Compras cercanas: 1 grupo");
    // Sin ninguno se dice «No encontramos procesos con estos filtros».
    expect(decir("procesos", 0, { conDias: 0, csv: 0 })).toBe("Procesos: ");
  });
});

describe("aviso al cambiar un filtro", () => {
  const decir = (
    n: number,
    cambios: Partial<FiltrosAnalisis> = {},
    {
      total = n,
      csv = n,
      hayCercanas = false,
      consultaVacia = false,
    }: {
      total?: number;
      csv?: number;
      hayCercanas?: boolean;
      consultaVacia?: boolean;
    } = {},
  ) => {
    const filtros = {
      ...FILTROS,
      pestana: "procesos",
      ...cambios,
    } as FiltrosAnalisis;
    const { cuenta, especial } = avisoDeFiltros(
      filtros,
      filtros.pestana === "procesos"
        ? { tipo: "procesos", total, filas: [], limite: 10 }
        : filtros.pestana === "cercanas"
          ? { tipo: "cercanas", total, compras: 0, grupos: [], limite: 10 }
          : {
              tipo: "grupos",
              agrupados: { total, grupos: [], sinGrupo: 0 },
              limite: 10,
            },
      { n, consultaVacia },
      csv,
      hayCercanas,
    );
    return [cuenta, especial].filter((texto) => texto !== "").join(" ");
  };
  const POCOS =
    "con estos filtros. Mostramos cada uno; la mediana aparece desde 5.";
  const NINGUNO =
    "No encontramos procesos con estos filtros. Quita un filtro o usa una palabra más general.";

  it("dice los procesos de «Procesos», no las filas de la pestaña", () => {
    for (const pestana of ["unidad", "proveedor", "producto"] as const) {
      expect(decir(1_200, { pestana }, { total: 18 })).toBe(
        "Hay 1,200 procesos.",
      );
      expect(decir(1, { pestana })).toBe(`Solo hay 1 proceso ${POCOS}`);
    }
    expect(decir(5)).toBe("Hay 5 procesos.");
    expect(decir(4)).toBe(`Solo hay 4 procesos ${POCOS}`);
    expect(decir(0)).toBe(NINGUNO);
  });

  it("con una barra de días, los de la tabla; en las demás pestañas no filtra", () => {
    const dias = { dias: "8-14" } as const;
    const tabla = "La tabla muestra solo procesos con 8 a 14 días:";
    expect(decir(9, dias, { total: 0 })).toBe(`${tabla} ningún proceso.`);
    expect(decir(9, dias, { total: 1 })).toBe(`${tabla} 1 proceso.`);
    expect(decir(9_000, dias, { total: 1_200 })).toBe(
      `${tabla} 1,200 procesos.`,
    );
    expect(decir(2, dias, { total: 1 })).toBe(
      `${tabla} 1 proceso. Solo hay 2 procesos ${POCOS}`,
    );
    expect(decir(9, { ...dias, pestana: "unidad" })).toBe("Hay 9 procesos.");
  });

  it("en «Compras cercanas», los grupos", () => {
    const cercanas = { pestana: "cercanas" } as const;
    const grupos = (total: number, n = 9, csv = n) =>
      decir(n, cercanas, { total, csv, hayCercanas: true });
    expect(grupos(0)).toBe(
      "Con estos filtros no hay compras cercanas que sumen más de Q90,000.",
    );
    expect(grupos(1)).toBe("Hay 1 grupo de compras cercanas.");
    expect(grupos(1_200)).toBe("Hay 1,200 grupos de compras cercanas.");
    expect(grupos(1, 3)).toBe(
      `Hay 1 grupo de compras cercanas. Solo hay 3 procesos ${POCOS}`,
    );
    expect(grupos(1, 0, 1)).toBe(
      "Hay 1 grupo de compras cercanas. Hay 1 proceso adjudicado con estos filtros, sin días de evaluación. Las cifras y tablas de esta página no lo cuentan, salvo «Compras cercanas», que no usa esos días. Descarga el CSV para verlo.",
    );
    expect(grupos(1, 0)).toBe("Hay 1 grupo de compras cercanas.");
    // Sin grupos ni procesos la tabla no sale: habla el aviso de siempre.
    expect(decir(0, cercanas)).toBe(NINGUNO);
  });

  it("sin cifras, lo que dice la página en su lugar", () => {
    expect(decir(0, {}, { csv: 1_200 })).toBe(
      "Hay 1,200 procesos adjudicados con estos filtros, sin días de evaluación. Las cifras y tablas de esta página no los cuentan. Descarga el CSV para verlos.",
    );
    expect(decir(0, { hasta: "2026-10" })).toBe(
      "No encontramos procesos con estos filtros. Quita el periodo o usa una palabra más general.",
    );
    expect(decir(0, { q: "de la" }, { consultaVacia: true })).toBe(
      "«de la» son palabras comunes que no se pueden buscar. Escribe un producto o servicio, por ejemplo «medicamentos».",
    );
  });
});

describe("histograma", () => {
  it("su aria-label empieza con el título visible", () => {
    const html = renderToStaticMarkup(<Histograma barras={[]} />);
    expect(html).toMatch(/aria-label="Días en evaluación: /);
  });

  it("una semana con 0 procesos lleva la clase cero; la de 1, no", () => {
    const barra = (n: number) => ({
      id: `s${n}`,
      etiqueta: `s${n}`,
      n,
      v: n / 2,
      mediana: false,
      seleccionada: false,
      href: "/analisis",
    });
    const html = renderToStaticMarkup(
      <Histograma barras={[barra(0), barra(1)]} />,
    );
    expect(html.match(/class="hb cero"/g)).toHaveLength(1);
    expect(html.match(/class="hb"/g)).toHaveLength(1);
  });

  it.each([
    ["procesos", true],
    ["unidad", false],
    ["proveedor", false],
    ["producto", false],
    ["cercanas", false],
  ] as const)("en «%s», anuncia el rango de días: %s", (pestana, anuncia) => {
    const html = renderToStaticMarkup(
      <SeccionHistograma
        filtros={{ ...FILTROS, dias: "8-14", pestana }}
        histograma={[{ tramo: tramoDe("8-14")!, n: 6 }]}
        mediana={null}
        enlace={() => "/analisis"}
      />,
    );
    expect(html.includes("La tabla muestra solo procesos con")).toBe(anuncia);
    expect(html.includes("Quitar este filtro")).toBe(anuncia);
    expect(html).toContain(`aria-pressed="${anuncia}"`);
  });
});

describe("paginación de Análisis", () => {
  const pagina50 = (total: number, compras = total * 2) =>
    renderToStaticMarkup(
      <TablaCercanas
        filtros={{ ...FILTROS, pagina: 50 }}
        tabla={{
          tipo: "cercanas",
          total,
          compras,
          grupos: [grupo("G1", "HOSPITAL GENERAL")],
          limite: 10,
        }}
        enlace={() => "/analisis"}
      />,
    );

  it("con más de 500 filas se corta en la página 50 y manda al CSV", () => {
    const html = pagina50(1234);
    expect(html).toContain("Página 50 de 50");
    expect(html).not.toMatch(/<a[^>]*>Siguiente →/);
    expect(html).toContain(
      "Se muestran las primeras 500 filas. Para ver todas, descarga el CSV.",
    );
  });

  it("con más de 50,000 procesos no promete que el CSV los trae todos", () => {
    const procesos = (total: number) =>
      renderToStaticMarkup(
        <TablaProcesos
          filtros={{ ...FILTROS, pestana: "procesos", pagina: 50 }}
          tabla={{ tipo: "procesos", total, filas: [], limite: 10 }}
          enlace={() => "/analisis"}
        />,
      );
    for (const total of [49_999, 50_000]) {
      expect(procesos(total)).toContain("Para ver todas, descarga el CSV.");
    }
    expect(procesos(50_001)).toContain(
      "El CSV trae hasta 50,000 procesos: agrega filtros para verlos todos.",
    );
  });

  it("Compras cercanas avisa del corte en 50,000 compras antes de bajar", () => {
    const cabe = pagina50(1234, 50_000);
    expect(cabe).toContain("Descargar todos en CSV (una fila por compra)");
    expect(cabe).toContain("Para ver todas, descarga el CSV.");
    expect(cabe).not.toContain("El CSV trae");
    const html = pagina50(1234, 50_001);
    const aviso = html.indexOf(
      "El CSV trae las primeras 50,000 compras de 50,001. Agrega filtros para bajar el resto.",
    );
    expect(aviso).toBeGreaterThan(-1);
    expect(aviso).toBeLessThan(
      html.indexOf(
        "Descargar las primeras 50,000 en CSV (una fila por compra)",
      ),
    );
    expect(html).toContain(
      "El CSV trae hasta 50,000 compras: agrega filtros para verlas todas.",
    );
    expect(html).not.toContain("Descargar todos");
    expect(html).not.toContain("Para ver todas");
  });

  it("si todo cabe, no hay nota", () => {
    expect(pagina50(500)).not.toContain("Se muestran las primeras");
  });
});

/** La etiqueta de apertura del elemento con ese id, sin depender del orden. */
function etiqueta(html: string, id: string): string {
  const inicio = html.lastIndexOf("<", html.indexOf(`id="${id}"`));
  return html.slice(inicio, html.indexOf(">", inicio) + 1);
}

describe("Pregunta", () => {
  it("el teclado del celular muestra «buscar» en Enter", () => {
    const html = renderToStaticMarkup(
      <Pregunta q="" placeholder="Ej.: guantes" ocultos={[]} />,
    );
    const q = etiqueta(html, "q");
    expect(q.startsWith("<textarea")).toBe(true);
    expect(q).toContain('enterKeyHint="search"');
  });
});

describe("Procesos (v4.2)", () => {
  const fila = {
    nog: "32009046",
    ocid: "ocds-xqjsxa-32009046",
    tipoNumero: "NOG",
    titulo: "COMPRA DE DEXKETOPROFENO",
    estado: "Adjudicado",
    unidad: "HOSPITAL GENERAL",
    entidad: "INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL -IGSS-",
    cierre: "2026-10-01T10:00:00-06:00",
    adjudicacion: "2026-11-18T10:00:00-06:00",
    diasEvaluacion: 48,
    ofertas: 1,
    ofertasGtq: 1,
    ofertaMinGtq: "18300.00",
    ofertaMaxGtq: "18300.00",
    montoGtq: "18300.00",
  };

  it("el título enlaza, el NOG va debajo y el enlace lo nombra", () => {
    const html = renderToStaticMarkup(
      <TablaProcesos
        filtros={{ ...FILTROS, pestana: "procesos" }}
        tabla={{ tipo: "procesos", total: 1, filas: [fila], limite: 50 }}
        enlace={() => "/analisis"}
      />,
    );
    expect(html).not.toContain('<th scope="col">NOG</th>');
    expect(html).toContain(
      '<td class="t"><a class="pn" aria-label="Compra de dexketoprofeno, NOG 32009046" href="/analisis/proceso/32009046">Compra de dexketoprofeno</a>',
    );
    expect(html).toContain('<span class="nog num">NOG\u00a032009046</span>');
    expect(html).toContain('class="r num dd" data-l="Días en evaluación">48');
    // El título completo sale en un solo tooltip, no en el title nativo.
    expect(html).not.toContain(" title=");
    expect(html.match(/popover="manual" aria-hidden="true"/g)).toHaveLength(1);
  });

  it("sin unidad dice qué falta: en tarjetas no hay etiqueta", () => {
    const html = renderToStaticMarkup(
      <TablaProcesos
        filtros={{ ...FILTROS, pestana: "procesos" }}
        tabla={{
          tipo: "procesos",
          total: 1,
          filas: [{ ...fila, unidad: null }],
          limite: 50,
        }}
        enlace={() => "/analisis"}
      />,
    );
    expect(html).toContain('<span class="u1">Unidad no publicada</span>');
  });

  it("una sola oferta dice «Una oferta»", () => {
    expect(textoRango(fila)).toBe("Una oferta");
  });
});

describe("Así lo entendimos", () => {
  it("muestra la unión sin el operador OR", () => {
    const fichas = fichasDe(
      { ...FILTROS, q: "guantes OR mascarillas", pestana: "procesos" },
      {
        entidades: [],
        unidades: [],
        modalidades: [],
        rubros: [],
        departamentos: [],
        proveedores: [],
        meses: [],
      },
    );
    expect(fichas[0]).toMatchObject({
      k: "Palabras",
      v: "guantes, mascarillas (cualquiera)",
    });
  });

  it("el título para guardar tampoco muestra OR", () => {
    expect(
      tituloDeBusqueda({ ...FILTROS, q: "adquisicion OR mantenimiento" }, []),
    ).toBe("adquisicion, mantenimiento (cualquiera)");
  });
});
