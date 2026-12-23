import type { GrupoCercano } from "@radar-guatecompras/core/compras-cercanas";
import type {
  AdjudicacionFicha,
  Ficha,
} from "@radar-guatecompras/core/consultas";
import type {
  OfertaProceso,
  ProcesoAnalisis as Proceso,
} from "@radar-guatecompras/core/proceso-analisis";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProcesoAnalisis } from "./ProcesoAnalisis";

const FICHA = {
  nog: "29921414",
  ocid: "ocds-xqjsxa-29921414",
  titulo: "COMPRA DE INSUMOS",
  estado: "Adjudicado",
  modalidad: "Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)",
  fechaPublicacion: "2026-11-10T15:00:00Z",
  cierrePublicado: null,
  cierre: {
    tipo: "deducido",
    fecha: "2026-11-12T15:19:00Z",
    regla: "version_tras_ultima_oferta",
  },
  fechaAdjudicacion: "2026-11-17T16:00:00Z",
  diasAbierta: 2,
  diasEvaluacion: 5,
  nOfertas: 2,
  tipoNumero: "NOG",
  ofertaMinGtq: "13200.00",
  ofertaMaxGtq: "84000.00",
  categoriaAprox: "Salud e insumos hospitalarios",
  comprador: {
    nit: "1",
    nombre: "MINISTERIO DE SALUD",
    unidadGcuc: "1",
    unidadNombre: "HOSPITAL",
    departamento: "GUATEMALA",
  },
  items: [],
} as unknown as Ficha;

const adjudicacion = (id: string, monto: string): AdjudicacionFicha => ({
  id,
  proveedorId: id,
  proveedor: `PROVEEDOR ${id}`,
  montoGtq: monto,
  fecha: "2026-11-17T16:00:00Z",
  estado: "Habilitado",
});

const oferta = (
  posicion: number,
  monto: string,
  resultado: OfertaProceso["resultado"],
): OfertaProceso => ({
  posicion,
  oferentes: [`OFERENTE ${posicion}`],
  montoGtq: monto,
  moneda: "GTQ",
  resultado,
});

const BASE: Proceso = {
  ficha: FICHA,
  codigoIgss: null,
  solicitud: null,
  adjudicaciones: [adjudicacion("A", "84000.00")],
  lotes: false,
  montoAdjudicadoGtq: "84000.00",
  ofertas: [
    oferta(1, "13200.00", "No adjudicada"),
    oferta(2, "84000.00", "Adjudicada"),
  ],
  parecidos: null,
  mismoProducto: null,
  meses: 1,
};

/** Mediodía del 24 nov 2026 en Guatemala, como en las otras pruebas. */
const AHORA = new Date("2026-11-24T12:00:00-06:00");
const DIA_MS = 24 * 60 * 60 * 1000;

const pintar = (proceso: Partial<Proceso>) =>
  renderToStaticMarkup(
    <ProcesoAnalisis
      proceso={{ ...BASE, ...proceso }}
      volver="/analisis"
      ahora={AHORA}
    />,
  );

/** Vigente, sin cierre ni adjudicación, publicado hace `dias` días. */
const vigente = (dias: number, cambios: Partial<Ficha> = {}) =>
  pintar({
    ficha: {
      ...FICHA,
      estado: "Vigente",
      cierre: { tipo: "vigente" },
      fechaPublicacion: new Date(AHORA.getTime() - dias * DIA_MS).toISOString(),
      diasAbierta: null,
      diasEvaluacion: null,
      fechaAdjudicacion: null,
      ...cambios,
    },
    adjudicaciones: [],
    montoAdjudicadoGtq: null,
    ofertas: [],
  });

const OPORTUNIDAD = 'href="/oportunidades/29921414"';

const filas = (html: string) =>
  [...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((m) => m[1] ?? "");

describe("ficha de proceso en análisis", () => {
  it("la tabla de ofertas tiene caption para lectores y th con scope", () => {
    const html = pintar({});
    expect(html).toContain(
      '<caption class="sr">Ofertas de este proceso</caption>',
    );
    expect(html).not.toMatch(/<th(?=[ >])(?![^>]*scope="col")/);
  });

  it("la línea de tiempo no tiene fila del acta con fecha", () => {
    const html = pintar({});
    const actas = filas(html).filter((fila) => fila.includes("Acta"));
    expect(actas).toHaveLength(1);
    expect(actas[0]).not.toContain("<time");
    expect(html).toContain("<b>Abierta a ofertas: 2 días</b> · 10 al 12 nov");
    expect(html).toContain(
      "<b>En evaluación hasta adjudicar: 5 días</b> · 12 al 17 nov",
    );
    expect(html).toContain("2.ª de 2 ofertas por precio");
    expect(html).toContain('class="pt win"');
    expect(html).toContain("Q84,000");
    expect(html).toContain("A Proveedor a, por Q84,000.");
    // Adjudicada: ya no recibe ofertas.
    expect(html).not.toContain("recibe ofertas");
  });

  it("prescindido con días en evaluación: el tramo no dice «hasta adjudicar»", () => {
    const html = pintar({
      ficha: { ...FICHA, estado: "Prescindido", diasEvaluacion: 114 },
      adjudicaciones: [],
      montoAdjudicadoGtq: null,
      ofertas: [],
    });
    expect(html).toContain("<b>En evaluación: 114 días</b>");
    expect(html).toContain(
      'aria-label="Abierta a ofertas: 2 días, En evaluación: 114 días"',
    );
    expect(html).toContain("Sin adjudicación");
    expect(html).not.toContain("hasta adjudicar");
  });

  it("adjudicado: el tramo y su aria-label dicen «hasta adjudicar»", () => {
    const html = pintar({});
    expect(html).toContain("<b>En evaluación hasta adjudicar: 5 días</b>");
    expect(html).toContain(
      'aria-label="Abierta a ofertas: 2 días, En evaluación hasta adjudicar: 5 días"',
    );
  });

  it("v4.2: 0 días es «mismo día» y el aviso enlaza a /analisis#calc", () => {
    const html = pintar({
      ficha: { ...FICHA, diasAbierta: 0, diasEvaluacion: 0 },
    });
    expect(html).toContain("<b>Abierta a ofertas: mismo día</b>");
    expect(html).toContain('<span class="junto">Mismo día</span>');
    expect(html).toContain('href="/analisis#calc"');
    expect(html).toContain(
      "Una oferta más baja puede quedar fuera por requisitos. El criterio está en el acta de Guatecompras.",
    );
  });

  it("con lotes no da posición ni marca una sola adjudicada", () => {
    const html = pintar({
      lotes: true,
      adjudicaciones: [
        adjudicacion("A", "13200.00"),
        adjudicacion("B", "84000.00"),
      ],
      ofertas: [
        oferta(1, "13200.00", "Adjudicada"),
        oferta(2, "84000.00", "Adjudicada"),
      ],
    });
    expect(html).toContain(
      "Este proceso tiene 2 adjudicaciones; la posición por precio no aplica.",
    );
    expect(html).toContain("A 2 proveedores, por Q84,000.");
    expect(html.match(/<tr class="w">/g)).toHaveLength(2);
    expect(html).not.toMatch(/\.ª de \d+ ofertas/);
    expect(html).not.toContain("pt win");
  });

  it("oferentes con aProveedorNombre, como en el resto de la web", () => {
    const html = pintar({
      ofertas: [
        {
          ...oferta(1, "84000.00", "Adjudicada"),
          oferentes: [
            "LOPEZ,PEREZ,,JUAN,CARLOS",
            "DROGUERIA X, SOCIEDAD ANONIMA",
          ],
        },
      ],
    });
    expect(html).toContain(
      "Lopez Perez Juan Carlos y Drogueria X, Sociedad Anónima",
    );
  });

  it("sin ofertas: lo dice y no dibuja la gráfica", () => {
    const html = pintar({ ofertas: [] });
    expect(html).toContain(
      "Guatecompras no publicó ofertas para este proceso.",
    );
    expect(html).not.toContain('class="puntos"');
  });

  it("vigente: sin tramos que no se calculan ni fila del acta", () => {
    const html = vigente(5);
    expect(html).not.toContain('class="tl"');
    expect(html).not.toContain("Acta");
    expect(html).toContain("Consúltala en Guatecompras");
  });

  it.each([
    [
      "futura",
      new Date(AHORA.getTime() + DIA_MS).toISOString(),
      "Vigente, recibe ofertas.",
      "Fecha publicada en los datos abiertos. Puede cambiar: confírmala en Guatecompras.",
    ],
    [
      "pasada",
      new Date(AHORA.getTime() - DIA_MS).toISOString(),
      "Vigente en los datos cargados.",
      "Fecha publicada en los datos abiertos. Puede cambiar: confírmala en Guatecompras.",
    ],
    [
      "sin publicar",
      null,
      "Vigente, recibe ofertas.",
      "Consúltala en Guatecompras: los datos abiertos no la traen para este concurso.",
    ],
  ])(
    "línea de tiempo con fecha de cierre %s",
    (_caso, cierrePublicado, estado, dice) => {
      const html = vigente(5, { cierrePublicado });
      expect(html).toContain(estado);
      expect(html).toContain(dice);
      expect(html.includes("recibe ofertas")).toBe(
        estado === "Vigente, recibe ofertas.",
      );
      expect(html.includes("Sin fecha")).toBe(cierrePublicado === null);
      if (cierrePublicado !== null) {
        expect(html).toContain(`dateTime="${cierrePublicado}"`);
      }
      expect(html).not.toContain("mientras está vigente");
    },
  );

  it.each([
    ["pasado", -DIA_MS, "Sin adjudicación en los datos cargados"],
    ["futuro", DIA_MS, "Sigue vigente"],
    ["sin publicar", null, "Sigue vigente"],
  ])("«Días en evaluación», vigente con cierre %s", (_caso, desfase, dice) => {
    const html = vigente(5, {
      cierrePublicado:
        desfase === null
          ? null
          : new Date(AHORA.getTime() + desfase).toISOString(),
    });
    const indicador = /Días en evaluación<\/dt><dd class="sin">([^<]*)</;
    expect(indicador.exec(html)?.[1]).toBe(dice);
  });

  it("«Ver como oportunidad» solo en una compra abierta, como en la bandeja", () => {
    expect(vigente(59)).toContain(OPORTUNIDAD);
    expect(vigente(61)).not.toContain(OPORTUNIDAD);
    expect(vigente(5, { tipoNumero: "NPG" })).not.toContain(OPORTUNIDAD);
    expect(
      vigente(5, { modalidad: "Casos de Excepción (Art. 44 LCE)" }),
    ).not.toContain(OPORTUNIDAD);
    // Adjudicado: no es compra abierta.
    expect(pintar({})).not.toContain(OPORTUNIDAD);
  });

  it("contexto: descripción publicada, código UNSPSC y rubro no oficial", () => {
    const item = {
      id: "1",
      descripcion: "FENOFIBRATO",
      unspsc: "51121809",
      cantidad: "42200.0000",
      unidad: "Cápsula",
    };
    const html = pintar({ ficha: { ...FICHA, items: [item, item, item] } });
    expect(html).toContain("UNSPSC 51121809 · Cantidad: 42,200 (Cápsula)");
    expect(html).toContain("y 2 más en Guatecompras");
    expect(html).toContain("no es la categoría oficial");
    expect(pintar({})).toContain("<dt>Producto</dt><dd>No publicado</dd>");
  });

  it("mismo producto: con más de las que se listan dice «y N más»", () => {
    const fila = (i: number) => ({
      nog: String(32000000 + i),
      unidad: `DMP GUANAGAZAPA ${i}`,
      ofertas: 2,
      montoGtq: "1000.00",
    });
    const html = pintar({
      codigoIgss: "10578",
      mismoProducto: {
        total: 12,
        lista: Array.from({ length: 10 }, (_, i) => fila(i)),
      },
    });
    expect(html).toContain("y 2 más · </span>");
    expect(html).toContain("DMP Guanagazapa 1");
    // Tabla con caption solo para lectores y encabezados con scope.
    expect(html).toContain(
      '<caption class="sr">Mismo producto en otras unidades</caption>',
    );
    expect(html).not.toMatch(/<th(?=[ >])(?![^>]*scope="col")/);
    expect(html).toContain("Analizar el código 10578");
    const sinMas = pintar({
      codigoIgss: "10578",
      mismoProducto: { total: 1, lista: [fila(1)] },
    });
    expect(sinMas).not.toContain("más · ");
    const ninguna = pintar({
      codigoIgss: "10578",
      mismoProducto: { total: 0, lista: [] },
    });
    expect(ninguna).toContain("Ninguna otra unidad tiene un proceso");
  });

  it("oferta en otra moneda: con su moneda y sin posición", () => {
    const html = pintar({
      ofertas: [
        oferta(1, "84000.00", "Adjudicada"),
        {
          posicion: null,
          oferentes: ["OFERENTE USD"],
          montoGtq: null,
          moneda: "USD",
          resultado: "No adjudicada",
        },
      ],
    });
    expect(html).toContain("Otra moneda");
    expect(html).toContain("En USD: monto en Guatecompras");
    expect(html).toContain("1 oferta en quetzales");
  });
  it("rango: una sola oferta por cuántas hay en quetzales; iguales, «todas por»", () => {
    const una = pintar({
      ofertas: [oferta(1, "84000.00", "Adjudicada")],
    });
    expect(una).toContain("Una sola oferta en quetzales");
    const iguales = pintar({
      ofertas: [
        oferta(1, "10000.00", "No adjudicada"),
        oferta(1, "10000.40", "Adjudicada"),
      ],
    });
    expect(iguales).toContain("Todas por Q10,000 (2 ofertas en quetzales)");
    expect(iguales).not.toContain("Q10,000 a Q10,000");
    expect(iguales).not.toContain("Una sola oferta");
    expect(iguales).toContain("2 ofertas en quetzales, todas por Q10,000.");
  });

  it("adjudicada en otra moneda: lo dice en vez de «no aparece»", () => {
    const html = pintar({
      ofertas: [
        oferta(1, "13200.00", "No adjudicada"),
        {
          posicion: null,
          oferentes: ["OFERENTE USD"],
          montoGtq: null,
          moneda: "USD",
          resultado: "Adjudicada",
        },
      ],
    });
    expect(html).toContain(
      "La adjudicada está en otra moneda, fuera del rango en quetzales.",
    );
    expect(html).not.toContain("no aparece");
  });

  it("rango: cada monto entero y el ancho en caracteres para la letra", () => {
    expect(pintar({})).toContain(
      '<dd class="t-fig" style="--n:17"><span class="junto">Q13,200 a</span> <span class="junto">Q84,000</span></dd>',
    );
  });

  it("migas al NOG; el regreso con filtros solo si llegó con filtros", () => {
    const html = pintar({});
    expect(html).toContain('<li aria-current="page">NOG 29921414</li>');
    expect(html).not.toContain("Volver a tu búsqueda");
    const conFiltros = renderToStaticMarkup(
      <ProcesoAnalisis
        proceso={BASE}
        volver="/analisis?rubro=salud"
        ahora={AHORA}
      />,
    );
    expect(conFiltros).toMatch(
      /href="\/analisis\?rubro=salud"[^>]*>.*?Volver a tu búsqueda/,
    );
  });

  it("mediana de 0 días es «mismo día»; sin mediana lo dice", () => {
    const html = pintar({
      parecidos: {
        n: 12,
        medianaDiasEvaluacion: 0,
        medianaOfertas: null,
        grupo: { entidad: "IGSS", modalidad: "Cotización", rubro: "Salud" },
      },
    });
    expect(html).toContain("Mediana de procesos parecidos: mismo día");
    expect(html).toContain("Sin datos suficientes para comparar");
    expect(html).toContain("Comparado con 12 procesos de IGSS, cotización,");
  });

  it("sin otros procesos parecidos: en palabras, nunca «0 procesos»", () => {
    const html = pintar({
      parecidos: {
        n: 0,
        medianaDiasEvaluacion: null,
        medianaOfertas: null,
        grupo: {
          entidad: "IGSS",
          modalidad: "Procedimientos regulados por el artículo 54 LCE",
          rubro: "Salud",
        },
      },
    });
    expect(html).toContain(
      "Sin otros procesos de IGSS, procedimientos regulados por el artículo 54 LCE, rubro «Salud», adjudicados en el último mes cargado.",
    );
    expect(html).not.toContain("0 procesos");
  });

  it("rotula NOG o NPG según el número", () => {
    expect(pintar({})).toMatch(/<b class="num">NOG.29921414<\/b>/);
    expect(pintar({ ficha: { ...FICHA, tipoNumero: "NPG" } })).toMatch(
      /<b class="num">NPG.29921414<\/b>/,
    );
  });

  it("NPG: sin enlace ?nog= a Guatecompras y «Copiar NPG»", () => {
    const nog = pintar({});
    expect(nog).toContain("consultaConcurso.aspx?nog=29921414");
    expect(nog).toContain("Copiar NOG 29921414");
    const npg = pintar({ ficha: { ...FICHA, tipoNumero: "NPG" } });
    expect(npg).not.toContain("consultaConcurso.aspx");
    expect(npg).not.toContain("Ver en Guatecompras");
    expect(npg).toContain("Copiar NPG 29921414");
  });

  describe("compras cercanas", () => {
    const grupo = (
      id: string,
      proveedor: string,
      codigoIgss: string | null,
    ): GrupoCercano => ({
      id,
      ventana: 0,
      unidad: { gcuc: "6-1", nombre: "CENTRO MEDICO MILITAR" },
      entidad: { nit: "1", nombre: "MINISTERIO DE LA DEFENSA NACIONAL" },
      proveedor: {
        id: `GT-NIT-${proveedor}`,
        nit: proveedor,
        nombre: `PROVEEDOR ${proveedor}`,
      },
      codigoIgss,
      n: 2,
      sumaGtq: "164700.00",
      desde: "2026-11-17",
      hasta: "2026-11-17",
      minimoGtq: "80700.00",
      maximoGtq: "84000.00",
      medianaGtq: "82350.00",
      cerca: 0,
      compras: [
        {
          nog: "29921414",
          tipoNumero: "NOG",
          montoGtq: "84000.00",
          fecha: "2026-11-17",
          titulo: null,
        },
        {
          nog: "29921422",
          tipoNumero: "NOG",
          montoGtq: "80700.00",
          fecha: "2026-11-17",
          titulo: null,
        },
      ],
    });
    const conCercanas = (cercanas: GrupoCercano[]) =>
      renderToStaticMarkup(
        <ProcesoAnalisis
          proceso={BASE}
          volver="/analisis"
          ahora={AHORA}
          cercanas={cercanas}
        />,
      );
    const texto = (html: string) => html.replace(/<[^>]+>/g, "");

    it("el aviso va antes de la lista de NOG del grupo", () => {
      const html = conCercanas([grupo("U6-1-P1-C0-20261117", "1", null)]);
      const aviso = html.indexOf("Esto es un indicador, no una acusación");
      expect(aviso).toBeGreaterThan(html.indexOf("Compras cercanas"));
      expect(aviso).toBeLessThan(html.indexOf("29921422"));
    });

    it("cada NOG con su fecha, separados por «·»", () => {
      const html = conCercanas([grupo("U6-1-P1-C0-20261117", "1", null)]);
      expect(texto(html)).toMatch(/NOG.29921422 · 17 nov 2026Q80,700\.00/);
    });

    it("sin grupo, no hay bloque", () => {
      expect(conCercanas([])).not.toContain("Compras cercanas");
    });

    it("sin código de producto no dice «del mismo producto»", () => {
      const t = texto(conCercanas([grupo("U6-1-P1-C0-20261117", "1", null)]));
      expect(t).toContain(
        "Este proceso es una de 2 compras directas sin código de producto, de esta unidad al mismo proveedor, el 17 nov 2026, que suman Q164,700.00.",
      );
      expect(t).not.toContain("del mismo producto");
    });

    it("en dos grupos (dos proveedores): los dos, con su proveedor, y un solo aviso", () => {
      const html = conCercanas([
        grupo("U6-1-P1-C10578-20261117", "1", "10578"),
        grupo("U6-1-P2-C0-20261117", "2", null),
      ]);
      const t = texto(html);
      expect(t).toContain("Proveedor 1 (NIT 1)");
      expect(t).toContain("Proveedor 2 (NIT 2)");
      expect(t).toContain(
        "compras directas del mismo producto, de esta unidad",
      );
      expect(t).toContain(
        "compras directas sin código de producto, de esta unidad",
      );
      expect(html.match(/Ver el grupo en Explorar/g)).toHaveLength(2);
      expect(t.match(/Esto es un indicador, no una acusación/g)).toHaveLength(
        1,
      );
      expect(t).not.toMatch(
        /fraccionamiento|irregular|sospech|alerta roja|riesgo/i,
      );
    });
  });
});
