import { expect, it } from "vitest";
import { aDepartamento, aProveedor, aTitulo, conDepartamento } from "./titulo";

it("pasa el título a minúsculas y mayúscula de oración", () => {
  expect(aTitulo("ADQUISICIÓN DE DIÉSEL PARA GENERADORES.")).toBe(
    "Adquisición de diésel para generadores.",
  );
  expect(aTitulo("COMPRA DE PAPEL. ENTREGA EN BODEGA")).toBe(
    "Compra de papel. Entrega en bodega",
  );
  expect(aTitulo("MINISTERIO DE LA DEFENSA NACIONAL")).toBe(
    "Ministerio de la Defensa Nacional",
  );
});

it("restituye departamentos, municipios e instituciones", () => {
  expect(
    aTitulo(
      "ADQUISICIÓN DE REPUESTOS PARA DIEZ VEHÍCULOS DEL PARQUE VEHICULAR DE LA BRIGADA DE COMUNICACIONES DEL EJÉRCITO DE GUATEMALA",
    ),
  ).toBe(
    "Adquisición de repuestos para diez vehículos del parque vehicular de la Brigada de Comunicaciones del Ejército de Guatemala",
  );
  expect(aTitulo("MUNICIPALIDAD DE CUBULCO, BAJA VERAPAZ")).toBe(
    "Municipalidad de Cubulco, Baja Verapaz",
  );
  expect(aTitulo("MUNICIPALIDAD DE SAN JERONIMO, BAJA VERAPAZ")).toBe(
    "Municipalidad de San Jerónimo, Baja Verapaz",
  );
  expect(aTitulo("INSTITUTO NACIONAL DE ELECTRIFICACIÓN, INDE")).toBe(
    "Instituto Nacional de Electrificación, INDE",
  );
  expect(aDepartamento("GUATEMALA")).toBe("Guatemala");
  expect(aDepartamento("BAJA VERAPAZ")).toBe("Baja Verapaz");
  expect(aDepartamento("PETEN")).toBe("Petén");
  expect(
    conDepartamento("Municipalidad de Cubulco, Baja Verapaz", "Baja Verapaz"),
  ).toBe("Municipalidad de Cubulco, Baja Verapaz");
});

it("conserva siglas y números ordinales", () => {
  expect(aTitulo("EMPRESA EJEMPLO S.A. SEGÚN ART. 17 LCE")).toBe(
    "Empresa ejemplo S. A. según art. 17 LCE",
  );
  expect(aTitulo("EMPRESA EJEMPLO S. A. Y UNA ONG")).toBe(
    "Empresa ejemplo S. A. y una ONG",
  );
  expect(aTitulo("PROCESO NOG 123 CON NIT Y CÓDIGO UNSPSC")).toBe(
    "Proceso NOG 123 con NIT y código UNSPSC",
  );
  expect(aTitulo("1ER. TRIMESTRE DEL SUMINISTRO")).toBe(
    "1er. Trimestre del suministro",
  );
});

it("separa el proveedor que viene con comas", () => {
  expect(aProveedor("RODRIGUEZ,ESTRADA,,ENRIQUE,EUGENIO")).toBe(
    "Rodriguez Estrada Enrique Eugenio",
  );
  expect(aProveedor("Proveedor Uno")).toBe("Proveedor uno");
  expect(aProveedor("PERUCH,HERNÁNDEZ,,GERMAN,BRAYAN")).toBe(
    "Peruch Hernández German Brayan",
  );
});

it("deja la sociedad anónima con su coma", () => {
  expect(aProveedor("A&C CONSULTING GROUP, SOCIEDAD ANÓNIMA")).toBe(
    "A&C consulting group, Sociedad Anónima",
  );
  expect(aProveedor("DISTRIBUIDORA EL SOL,SOCIEDAD ANONIMA")).toBe(
    "Distribuidora el sol, Sociedad Anónima",
  );
});

it("deja vacío un texto en blanco", () => {
  expect(aTitulo("   ")).toBe("");
  expect(aTitulo(null)).toBe("");
  expect(aTitulo(undefined)).toBe("");
});

it("conserva palabras con dígitos o barras", () => {
  expect(aTitulo("BID-3849/OC-GU-LPI-B-01/2026")).toBe(
    "BID-3849/OC-GU-LPI-B-01/2026",
  );
  expect(aTitulo("bid-3849/oc-gu-lpi-b-01/2026")).toBe(
    "bid-3849/oc-gu-lpi-b-01/2026",
  );
  expect(aTitulo("CODIGOS BID-3849/OC-GU-LPI-B-01/2026, NOG, Q87,400")).toBe(
    "Codigos BID-3849/OC-GU-LPI-B-01/2026, NOG, Q87,400",
  );
  expect(aTitulo("MONTO Q87,400 EXACTO")).toBe("Monto Q87,400 exacto");
  expect(aTitulo("q87,400")).toBe("q87,400");
  expect(aTitulo("MODALIDAD N/A DEL NOG")).toBe("Modalidad N/A del NOG");
  expect(
    aTitulo("CODIGO BID-3849/OC-GU-LPI-B-01/2026. ENTREGA INMEDIATA"),
  ).toBe("Codigo BID-3849/OC-GU-LPI-B-01/2026. Entrega inmediata");
});

it("restituye instituciones en mayúsculas sin tildes", () => {
  const casos: [string, string][] = [
    ["MINISTERIO PUBLICO", "Ministerio Público"],
    ["MINISTERIO DE ENERGIA Y MINAS", "Ministerio de Energía y Minas"],
    [
      "MINISTERIO DE COMUNICACIONES, INFRAESTRUCTURA Y VIVIENDA",
      "Ministerio de Comunicaciones, Infraestructura y Vivienda",
    ],
    [
      "MINISTERIO DE SALUD PUBLICA Y ASISTENCIA SOCIAL",
      "Ministerio de Salud Pública y Asistencia Social",
    ],
    ["MINISTERIO DE EDUCACION", "Ministerio de Educación"],
    ["MINISTERIO DE GOBERNACION", "Ministerio de Gobernación"],
    ["MINISTERIO DE LA DEFENSA NACIONAL", "Ministerio de la Defensa Nacional"],
    ["MINISTERIO DE FINANZAS PUBLICAS", "Ministerio de Finanzas Públicas"],
    [
      "MINISTERIO DE AGRICULTURA, GANADERIA Y ALIMENTACION",
      "Ministerio de Agricultura, Ganadería y Alimentación",
    ],
    ["ORGANISMO JUDICIAL", "Organismo Judicial"],
    ["CONTRALORIA GENERAL DE CUENTAS", "Contraloría General de Cuentas"],
    [
      "UNIVERSIDAD DE SAN CARLOS DE GUATEMALA",
      "Universidad de San Carlos de Guatemala",
    ],
    ["IGSS", "IGSS"],
    ["INDE", "INDE"],
    ["CONRED", "CONRED"],
    ["SAT", "SAT"],
    ["RENAP", "RENAP"],
    ["MP", "MP"],
  ];
  for (const [entrada, salida] of casos) {
    expect(aTitulo(entrada), entrada).toBe(salida);
  }
  expect(
    aTitulo(
      "DIRECCION GENERAL DEL MINISTERIO DE SALUD PUBLICA Y ASISTENCIA SOCIAL",
    ),
  ).toBe(
    "Direccion general del Ministerio de Salud Pública y Asistencia Social",
  );
  expect(
    aTitulo(
      "BRIGADA DE COMUNICACIONES DEL MINISTERIO DE COMUNICACIONES, INFRAESTRUCTURA Y VIVIENDA",
    ),
  ).toBe(
    "Brigada de Comunicaciones del Ministerio de Comunicaciones, Infraestructura y Vivienda",
  );
});

it("deja las siglas en mayúsculas solo como palabra completa", () => {
  expect(aTitulo("EL MP COMPRA EQUIPO")).toBe("El MP compra equipo");
  expect(aTitulo("SIEMPRE HAY COMPRA DE INSUMOS")).toBe(
    "Siempre hay compra de insumos",
  );
  expect(aTitulo("SATISFACCIÓN DEL SAT")).toBe("Satisfacción del SAT");
  expect(aTitulo("COMPRAS -RENAP- DEL IGSS")).toBe("Compras -RENAP- del IGSS");
  expect(aTitulo("LA SE-CONRED INFORMA")).toBe("La se-CONRED informa");
});

it("quita espacios y saltos sobrantes", () => {
  expect(aTitulo("  \n\tMINISTERIO DE EDUCACION\n")).toBe(
    "Ministerio de Educación",
  );
  expect(aTitulo("ADQUISICIÓN\n\nDE\t\tPAPEL")).toBe("Adquisición de papel");
  expect(aTitulo(" \n NOG \t ")).toBe("NOG");
  expect(aTitulo("  Q87,400  \n")).toBe("Q87,400");
});

it("titula nombres reales de Guatecompras OCDS", () => {
  expect(
    aTitulo(
      "[DA-DAC-A15][CD-315] ADQUISICIÓN DE KIT DE ACCESORIOS AUDIOVISUALES, SOLICITADO POR LA DIRECCIÓN NACIONAL DE ATENCIÓN INTEGRAL DEL CÁNCER, DEL MINISTERIO DE SALUD PÚBLICA Y ASISTENCIA SOCIAL.",
    ),
  ).toBe(
    "[DA-DAC-A15][CD-315] Adquisición de kit de accesorios audiovisuales, solicitado por la dirección nacional de atención integral del cáncer, del Ministerio de Salud Pública y Asistencia Social.",
  );
  expect(
    aTitulo(
      "Asesor Profesional 3 en Adquisiciones del Programa de Fortalecimiento de la Red Institucional de Servicios de Salud (PRORISS) BID 4791/OC-GU No. GU-L1163-P00160",
    ),
  ).toBe(
    "Asesor profesional 3 en adquisiciones del programa de fortalecimiento de la red institucional de servicios de salud (proriss) bid 4791/OC-GU no. GU-L1163-P00160",
  );
  expect(
    aTitulo(
      "CÓDIGO IGSS 10,403 CANAGLIFLOZINA HEMIHIDRATO, COMPRIMIDO RECUBIERTO 300MG. SOLICITUD: 4394/2026.",
    ),
  ).toBe(
    "Código IGSS 10,403 canagliflozina hemihidrato, comprimido recubierto 300MG. Solicitud: 4394/2026.",
  );
  expect(
    aTitulo(
      "ADQUISICIÓN  DE VEHÍCULOS TIPO PICK-UP BLINDADOS PARA USO DEL DEPARTAMENTO DE SEGURIDAD DEL MINISTERIO PÚBLICO, MP-L-21-2025",
    ),
  ).toBe(
    "Adquisición de vehículos tipo pick-up blindados para uso del departamento de seguridad del Ministerio Público, MP-L-21-2025",
  );
  expect(
    aTitulo(
      "2 BOLETOS AEREOS HACIA CIUDAD DEL ESTE, PARAGUAY Y RETORNO A GUATEMALA, PARA PERSONAL DE LA CONTRALORIA GENERAL DE CUENTAS\n",
    ),
  ).toBe(
    "2 boletos aereos hacia ciudad del este, paraguay y retorno a Guatemala, para personal de la Contraloría General de Cuentas",
  );
});

it("nunca pone mayúscula después de una cantidad o un código con coma", () => {
  expect(aTitulo("2 BOLETOS AEREOS")).toBe("2 boletos aereos");
  expect(aTitulo("200 SERVICIOS TÉCNICOS")).toBe("200 servicios técnicos");
  expect(aTitulo("CD-579-2026, ADQUISICIÓN DE EQUIPO")).toBe(
    "CD-579-2026, adquisición de equipo",
  );
  expect(aTitulo("COTIZACIÓN No. EC-013-2026, SERVICIO DE TELEFONÍA")).toBe(
    "Cotización no. EC-013-2026, servicio de telefonía",
  );
});

it("quita los <br /> que trae el título", () => {
  // NOG 32021216 del fixture.
  expect(
    aTitulo(
      "INSULINA NPH HUMANA SOLUCIÓN O SUSPENSIÓN INYECTABLE 100 U/ML VIAL <br />10 ML",
    ),
  ).not.toMatch(/<br/i);
});
