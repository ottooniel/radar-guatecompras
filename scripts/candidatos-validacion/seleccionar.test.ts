import { describe, expect, it } from "vitest";
import {
  COLUMNAS_CSV,
  MAX_POR_CATEGORIA,
  SIN_RUBRO,
  aCsv,
  construirLista,
  mediana,
  motivoExclusion,
  tipoDeNombre,
  type Adjudicacion,
} from "./seleccionar";

describe("tipo y exclusiones", () => {
  it("marca empresa por la forma societaria y, si no, persona individual", () => {
    expect(tipoDeNombre("OFFYMARKET, SOCIEDAD ANONIMA")).toBe("empresa");
    expect(tipoDeNombre("AENOR CENTROAMERICA, S.A. DE C.V.")).toBe("empresa");
    expect(tipoDeNombre("DISTRIBUIDORA REYMA LTDA.")).toBe("empresa");
    expect(tipoDeNombre("RUANO,AROCHE,MORÁN,ROXANDA,")).toBe(
      "persona_individual",
    );
  });

  it("deja fuera bancos, aseguradoras, entidades públicas y cadenas conocidas", () => {
    expect(motivoExclusion("BANCO INDUSTRIAL, S.A.")).toBe("banco");
    expect(motivoExclusion("BANQUETES DE GUATEMALA, SOCIEDAD ANONIMA")).toBe(
      null,
    );
    expect(motivoExclusion("SEGUROS UNIVERSALES SOCIEDAD ANONIMA")).toBe(
      "aseguradora",
    );
    expect(motivoExclusion("ASEGURADORA RURAL SOCIEDAD ANONIMA")).toBe(
      "aseguradora",
    );
    expect(motivoExclusion("CONTRALORIA GENERAL DE CUENTAS")).toBe(
      "entidad_publica",
    );
    expect(
      motivoExclusion("EMPRESA MUNICIPAL DE AGUA DE LA CIUDAD DE GUATEMALA"),
    ).toBe("entidad_publica");
    expect(
      motivoExclusion(
        "DIRECCION GENERAL DEL DIARIO DE CENTRO AMERICA Y TIPOGRAFIA NACIONAL",
      ),
    ).toBe("entidad_publica");
    expect(
      motivoExclusion(
        "INSTITUTO TECNICO DE CAPACITACION Y PRODUCTIVIDAD INTECAP",
      ),
    ).toBe("entidad_publica");
    expect(motivoExclusion("COMUNICACIONES CELULARES, SOCIEDAD ANONIMA")).toBe(
      "distribuidora_grande",
    );
    expect(motivoExclusion("RICOH DE GUATEMALA, SOCIEDAD ANONIMA")).toBe(
      "distribuidora_grande",
    );
    expect(motivoExclusion("NESTLE GUATEMALA SOCIEDAD ANONIMA")).toBe(
      "distribuidora_grande",
    );
    expect(motivoExclusion("ALMACENES PAIZ, S.A.")).toBe(
      "distribuidora_grande",
    );
    expect(motivoExclusion("RUANO,AROCHE,MORÁN,ROXANDA,")).toBe(null);
    expect(motivoExclusion("PAIZ,MAGAÑA,,MANUEL,JOSÉ")).toBe(null);
    expect(motivoExclusion("ENERGICA SOCIEDAD ANONIMA")).toBe(null);
    expect(
      motivoExclusion("MULTI INVERSIONES LA COLINA, SOCIEDAD ANÓNIMA"),
    ).toBe(null);
  });
});

describe("construirLista", () => {
  it("calcula la mediana y aplica los filtros numéricos", () => {
    expect(mediana([10, 30, 20])).toBe(20);
    expect(mediana([10, 40])).toBe(25);

    const { lista, resumen } = construirLista([
      ...proveedor("1", "TALLER UNO, S.A.", "51101500", 4, 4, 1000),
      ...proveedor("2", "TALLER DOS, S.A.", "51101500", 3, 2, 1000),
      ...proveedor("3", "TALLER TRES, S.A.", "51101500", 3, 3, 90_000),
      ...proveedor("4", "TALLER CUATRO, S.A.", "51101500", 1, 5, 1000),
      ...proveedor("5", "TALLER CINCO, S.A.", "51101500", 3, 41, 1000),
    ]);

    expect(lista.map((fila) => fila.nombre)).toEqual(["TALLER UNO, S.A."]);
    expect(resumen.fueraDeRango).toBe(2);
    expect(resumen.medianaAlta).toBe(1);
    expect(resumen.pocasInstituciones).toBe(1);
    expect(lista[0]).toMatchObject({
      categoria: "Salud e insumos hospitalarios",
      categoriaDudosa: false,
      tipo: "empresa",
      adjudicaciones: 4,
      instituciones: 4,
      mediana: 1000,
    });
    expect(lista[0]?.ocids).toHaveLength(3);
  });

  it("resume mínimo y máximo con más de un proveedor", () => {
    const { resumen } = construirLista([
      ...proveedor("a1", "UNO, S.A.", "51101500", 2, 3, 1000),
      ...proveedor("b2", "DOS, S.A.", "14101500", 4, 6, 2000),
    ]);
    expect(resumen.minAdjudicaciones).toBe(3);
    expect(resumen.maxAdjudicaciones).toBe(6);
    expect(resumen.minInstituciones).toBe(2);
    expect(resumen.maxMediana).toBe(2000);
    expect(resumen.enLista).toBe(2);
  });

  it("deduce el rubro por la descripción y lo marca dudoso si no hay señal", () => {
    const conTexto = construirLista(
      proveedor("m", "FARMACIA LOCAL, S.A.", "", 2, 3, 500, "medicamentos"),
    );
    expect(conTexto.lista[0]).toMatchObject({
      categoria: "Salud e insumos hospitalarios",
      categoriaDudosa: false,
    });

    const sinSenal = construirLista(
      proveedor("s", "TALLER SIN DATO, S.A.", "", 2, 3, 500, "varios"),
    );
    expect(sinSenal.lista[0]).toMatchObject({
      categoria: SIN_RUBRO,
      categoriaDudosa: true,
    });

    const otros = construirLista(
      proveedor("o", "SERVICIOS VARIOS, S.A.", "80111600", 2, 3, 500),
    );
    expect(otros.lista[0]).toMatchObject({
      categoria: "Otros tipos de bienes o servicios",
      categoriaDudosa: true,
    });
  });

  it("prioriza empresas, corta a 6 por categoría y a 40 en total", () => {
    const filas: Adjudicacion[] = [];
    for (let i = 0; i < 4; i += 1) {
      filas.push(
        ...proveedor(`e${i}`, `EMPRESA ${i}, S.A.`, "51101500", 2, 4, 1000),
      );
    }
    for (let i = 0; i < 4; i += 1) {
      filas.push(...proveedor(`p${i}`, `PERSONA ${i}`, "51101500", 5, 5, 1000));
    }
    const una = construirLista(filas);
    expect(una.lista).toHaveLength(MAX_POR_CATEGORIA);
    expect(una.lista.filter((fila) => fila.tipo === "empresa")).toHaveLength(4);
    expect(
      una.lista.filter((fila) => fila.tipo === "persona_individual"),
    ).toHaveLength(2);
    expect(una.lista[0]?.tipo).toBe("persona_individual");

    const muchas: Adjudicacion[] = [];
    const codigos = [
      "10101500",
      "14101500",
      "15101500",
      "22101500",
      "26101500",
      "43211500",
      "47101500",
      "53101500",
    ];
    for (const [indiceCategoria, codigo] of codigos.entries()) {
      for (let i = 0; i < 7; i += 1) {
        muchas.push(
          ...proveedor(
            `${indiceCategoria}-${i}`,
            `CASA ${indiceCategoria}-${i}, S.A.`,
            codigo,
            2 + (i % 3),
            4,
            1000,
          ),
        );
      }
    }
    const tope = construirLista(muchas);
    expect(tope.lista).toHaveLength(40);
    const porCategoria = new Map<string, number>();
    for (const fila of tope.lista) {
      porCategoria.set(
        fila.categoria,
        (porCategoria.get(fila.categoria) ?? 0) + 1,
      );
    }
    expect(porCategoria.size).toBe(8);
    for (const n of porCategoria.values()) {
      expect(n).toBeLessThanOrEqual(MAX_POR_CATEGORIA);
      expect(n).toBe(5);
    }
  });

  it("no cambia si se revuelve la entrada y el CSV no trae identificadores", () => {
    const filas = proveedor(
      "gt-nit-que-no-sale",
      "IMPRENTA, S.A.",
      "44101500",
      3,
      3,
      2500,
    );
    const derecho = construirLista(filas);
    const reves = construirLista([...filas].reverse());
    expect(aCsv(derecho.lista)).toBe(aCsv(reves.lista));
    const csv = aCsv(derecho.lista);
    expect(csv.startsWith(`${COLUMNAS_CSV.join(",")}\n`)).toBe(true);
    expect(csv).not.toContain("gt-nit-que-no-sale");
    expect(csv.toLowerCase()).not.toContain("nit");
    expect(csv.toLowerCase()).not.toContain("correo");
    expect(csv.toLowerCase()).not.toContain("telefono");
    expect(csv.toLowerCase()).not.toContain("direccion");
    const conComa = construirLista(
      proveedor('dice "hola", S.A.', "PAPEL, S.A.", "44101500", 2, 3, 10),
    );
    expect(aCsv(conComa.lista)).toContain('"PAPEL, S.A."');
  });
});

function proveedor(
  id: string,
  nombre: string,
  unspsc: string,
  instituciones: number,
  adjudicaciones: number,
  monto: number,
  descripcion = "",
): Adjudicacion[] {
  const filas: Adjudicacion[] = [];
  for (let i = 0; i < adjudicaciones; i += 1) {
    filas.push({
      proveedorId: id,
      nombre,
      ocid: `ocds-xqjsxa-${id.length * 100 + i}`,
      adjudicacionId: `adj-${id.length}-${i}`,
      monto: i === adjudicaciones - 1 ? monto : monto,
      institucion: `INSTITUCION ${i % instituciones}`,
      fechaIso: `2026-10-${String((i % 27) + 1).padStart(2, "0")}T15:00:00.000Z`,
      unspsc: unspsc === "" ? [] : [unspsc],
      descripciones: descripcion === "" ? [] : [descripcion],
    });
  }
  return filas;
}
