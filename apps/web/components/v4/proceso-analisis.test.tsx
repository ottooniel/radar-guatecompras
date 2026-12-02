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
  cierre: {
    tipo: "deducido",
    fecha: "2026-11-12T15:19:00Z",
    regla: "version_tras_ultima_oferta",
  },
  fechaAdjudicacion: "2026-11-17T16:00:00Z",
  diasAbierta: 2,
  diasEvaluacion: 5,
  nOfertas: 2,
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

const pintar = (proceso: Partial<Proceso>) =>
  renderToStaticMarkup(
    <ProcesoAnalisis proceso={{ ...BASE, ...proceso }} volver="/analisis" />,
  );

const filas = (html: string) =>
  [...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((m) => m[1] ?? "");

describe("ficha de proceso en análisis", () => {
  it("la línea de tiempo no tiene fila del acta con fecha", () => {
    const html = pintar({});
    const actas = filas(html).filter((fila) => fila.includes("Acta"));
    expect(actas).toHaveLength(1);
    expect(actas[0]).not.toContain("<time");
    expect(html).toContain("Abierta a ofertas: <b>2 días</b>");
    expect(html).toContain("En evaluación hasta adjudicar: <b>5 días</b>");
    expect(html).toContain("2.ª de 2 ofertas por precio");
    expect(html).toContain('class="pt win"');
    expect(html).toContain("Q84,000.00");
    expect(html).not.toContain("datos de ejemplo");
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
    expect(html).not.toMatch(/\.ª de \d+ ofertas/);
    expect(html).not.toContain("pt win");
  });

  it("sin ofertas: lo dice y no dibuja la gráfica", () => {
    const html = pintar({ ofertas: [] });
    expect(html).toContain(
      "Guatecompras no publicó ofertas para este proceso.",
    );
    expect(html).not.toContain('class="puntos"');
  });

  it("vigente: sin tramos que no se calculan, con enlace a oportunidad", () => {
    const html = pintar({
      ficha: {
        ...FICHA,
        estado: "Vigente",
        cierre: { tipo: "vigente" },
        diasAbierta: null,
        diasEvaluacion: null,
        fechaAdjudicacion: null,
      },
      adjudicaciones: [],
      montoAdjudicadoGtq: null,
      ofertas: [],
    });
    expect(html).not.toContain('class="tl"');
    expect(html).not.toContain("Acta");
    expect(html).toContain("Consúltalo en Guatecompras");
    expect(html).toContain('href="/oportunidades/29921414"');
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
});
