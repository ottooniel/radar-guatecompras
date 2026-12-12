import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DATO_PERSONAL_OCULTO as X,
  ocultarDatosPersonales,
} from "./datos-personales";
import { aTitulo, limpiarTitulo } from "./titulo";

// Títulos publicados en Guatecompras (IGSS, nov-dic 2026).
const CON_PACIENTE: [string, string][] = [
  [
    "Idursulfasa, solución para infusión intravenosa 6 mg / 3 ml (2 MG/ML), vial 3 ml., en cumplimiento al amparo 01020-2024-00229 de fecha 23-10-2024, para el paciente jefferson ángel david osorio hernández, con no. De afiliación 201102237220-3480641521401.",
    `Idursulfasa, solución para infusión intravenosa 6 mg / 3 ml (2 MG/ML), vial 3 ml., en cumplimiento al amparo 01020-2024-00229 de fecha 23-10-2024, para el paciente ${X}, con no. De afiliación ${X}.`,
  ],
  [
    "Compra de material de osteosintesis para el paciente edras josue recinos soto, no de afiliacion 3308175151801, fecha de cirugia 10-12-2026, no de presolicitud coex 120-2026",
    `Compra de material de osteosintesis para el paciente ${X}, no de afiliacion ${X}, fecha de cirugia 10-12-2026, no de presolicitud coex 120-2026`,
  ],
  [
    "Material de osteosíntesis para el paciente: james stividsón alvizurez de león. No. De afiliación: 3279170081101.",
    `Material de osteosíntesis para el paciente: ${X}. No. De afiliación: ${X}.`,
  ],
  [
    "ALM-1595/2026 C-S/C Lentes, o.D. Esf; +1.00; cil.; --- eje --- ; o.I esf ; plano; cil.; -2.00; eje x 180 lentes policarbonato blanco se solicita para paciente: dominick alexander adalid gonzález custodio afiliación: 2016-02417631 bh",
    `ALM-1595/2026 C-S/C Lentes, o.D. Esf; +1.00; cil.; --- eje --- ; o.I esf ; plano; cil.; -2.00; eje x 180 lentes policarbonato blanco se solicita para paciente: ${X} afiliación: ${X} bh`,
  ],
  [
    "Compra de material de osteosintesis para el paciente jennifer vanessa mendoza ruballo de rodriguez no. De afiliacion 280233619, fecha de cirugia 26-11-2026 no de presolicitud coex 118-2026",
    `Compra de material de osteosintesis para el paciente ${X} no. De afiliacion ${X}, fecha de cirugia 26-11-2026 no de presolicitud coex 118-2026`,
  ],
  [
    "F-2079/2026 C-21004 Aparato auxiliar auditivo; tipo: multicanal bilateral. Para paciente: josué joél muz equité afiliación: 176-031318",
    `F-2079/2026 C-21004 Aparato auxiliar auditivo; tipo: multicanal bilateral. Para paciente: ${X} afiliación: ${X}`,
  ],
  [
    "lentes se solicita para paciente: dayron isaac perez chutan afiliación: 188-158901 / 41154712",
    `lentes se solicita para paciente: ${X} afiliación: ${X}`,
  ],
  [
    "PARA EL PACIENTE: JULIA EDITH MILIÁN ARGUETA DE GALINDO AFILIACIÓN: 253-070478",
    `PARA EL PACIENTE: ${X} AFILIACIÓN: ${X}`,
  ],
];

// Sin «afiliación» ni dos puntos: el nombre igual se oculta.
const SIN_MARCA: [string, string][] = [
  [
    "Medicamento para paciente juan carlos perez lopez",
    `Medicamento para paciente ${X}`,
  ],
  ["Afiliado No. 1234567 paciente ana ruiz", `Afiliado No. ${X} paciente ${X}`],
];

// Casos de la revisión del PR #51 (frases de prueba, no publicadas).
const REVISION: [string, string][] = [
  [
    "Prótesis para paciente ana ruiz, afiliación 123456789, factura a nombre de Juan Pérez Distribuciones, S.A.",
    `Prótesis para paciente ${X}, afiliación ${X}, factura a nombre de Juan Pérez Distribuciones, S.A.`,
  ],
  [
    "Prótesis afiliación 123456789 a nombre de Ferretería El Sol, Sociedad Anónima",
    `Prótesis afiliación ${X} a nombre de Ferretería El Sol, Sociedad Anónima`,
  ],
  [
    "Medicamento para paciente pediátrico juan carlos perez lopez",
    `Medicamento para paciente pediátrico ${X}`,
  ],
  [
    "Prótesis para paciente adulto mayor maría lópez, afiliación 123456789",
    `Prótesis para paciente adulto mayor ${X}, afiliación ${X}`,
  ],
  [
    "Lentes para paciente rosa, afiliación 2016-02417631",
    `Lentes para paciente ${X}, afiliación ${X}`,
  ],
  [
    "Compra a nombre de pedro pablo garcía, afiliado 987654321",
    `Compra a nombre de ${X}, afiliado ${X}`,
  ],
  [
    "Ayuda para beneficiario luis fernando ramírez DPI 2547 89632 0101",
    `Ayuda para beneficiario ${X} DPI ${X}`,
  ],
  [
    "Silla de ruedas para paciente oncológico carlos perez, CUI: 1234567890101",
    `Silla de ruedas para paciente oncológico ${X}, CUI: ${X}`,
  ],
];

// Títulos reales con «paciente» o «pacientes» sin datos de nadie.
const SIN_DATOS = [
  "Tornillos corticales, a la medida del paciente;  Material: Acero inoxidable;  Uso: Cirugía;",
  "SERVICIOS DE HOSPITALIZACION GENERAL ENCAMAMIENTO DE OBSTETRICIA PARA PACIENTES DEL HOSPITAL DE MALACATAN",
  "Impresora de pasaportes, documentos de identificación y carnets;",
  "Medicamento para paciente: adulto mayor con diabetes",
  "Compra de cloro y escobas para escuelas del municipio",
  "Insumos para paciente renal crónico",
  "Medicamento para paciente con diabetes",
  "Traslado de paciente Hospital General San Juan de Dios",
  "Afiliación 2026 compra anual de insumos",
  "Cuota de afiliación 2026",
  "Medicamento para paciente pediátrico",
  "Programa de apoyo a beneficiarios del municipio",
  "Impresión de DPI para el registro",
  "Insumos para paciente quien requiere cirugía",
  // Ronda 2 de la revisión del PR #51: empresas tras «a nombre de».
  "Compra a nombre de Ferreteria El Sol, Sociedad Anonima",
  "Factura a nombre de Juan Pérez Distribuciones, S.A.",
  "Cheque a nombre de Inversiones López y Asociados",
  "Pago a nombre de pedro garcía lópez por servicios de transporte",
];

describe("ocultarDatosPersonales", () => {
  it.each(CON_PACIENTE)("oculta nombre y afiliación: %s", (entrada, salida) => {
    expect(ocultarDatosPersonales(entrada)).toBe(salida);
  });

  it.each(SIN_MARCA)(
    "oculta aun sin «afiliación» ni «:»: %s",
    (entrada, salida) => {
      expect(ocultarDatosPersonales(entrada)).toBe(salida);
    },
  );

  it.each(REVISION)("cubre descriptores, beneficiario y DPI: %s", (e, s) => {
    expect(ocultarDatosPersonales(e)).toBe(s);
  });

  it.each(SIN_DATOS)("deja intacto lo que no es de un paciente: %s", (t) => {
    expect(ocultarDatosPersonales(t)).toBe(t);
  });

  it("es idempotente", () => {
    for (const [entrada] of CON_PACIENTE) {
      const una = ocultarDatosPersonales(entrada);
      expect(ocultarDatosPersonales(una)).toBe(una);
    }
  });

  it("no deja rastro en lo que salen web y CSV", () => {
    for (const [entrada] of CON_PACIENTE) {
      for (const salida of [limpiarTitulo(entrada), aTitulo(entrada)]) {
        expect(salida).toContain(X);
        expect(salida).not.toMatch(/\d{6,}|jefferson|stivids|dominick|josué/i);
      }
    }
  });

  it("no cambia títulos ni descripciones de las 200 compras del fixture", () => {
    const titulos: string[] = [];
    const recorrer = (nodo: unknown): void => {
      if (Array.isArray(nodo)) {
        nodo.forEach(recorrer);
      } else if (nodo !== null && typeof nodo === "object") {
        for (const [clave, valor] of Object.entries(nodo)) {
          if (
            (clave === "title" || clave === "description") &&
            typeof valor === "string"
          ) {
            titulos.push(valor);
          }
          recorrer(valor);
        }
      }
    };
    recorrer(
      JSON.parse(
        readFileSync(
          new URL(
            "../../etl/test/fixtures/2026-11-muestra.json",
            import.meta.url,
          ),
          "utf8",
        ),
      ),
    );
    expect(titulos.length).toBeGreaterThan(100);
    for (const t of titulos) {
      expect(ocultarDatosPersonales(t)).toBe(t);
    }
  });
});
