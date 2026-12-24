import { describe, expect, it } from "vitest";
import {
  correoDeAlerta,
  type CompraDeCorreo,
  type DatosDelCorreo,
} from "./correo-alerta";
import { verificar } from "./tokens";

const SECRETO = "secreto-de-prueba-de-mas-de-32-caracteres";
const AHORA = new Date("2026-11-28T00:00:00-06:00");

const compra = (i: number): CompraDeCorreo => ({
  nog: String(25_000_000 + i),
  titulo: "COMPRA DE CLORO <b>",
  entidad: "MINISTERIO DE EDUCACIÓN",
  unidad: "DIRECCIÓN DEPARTAMENTAL",
  modalidad: "Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)",
  publicada: new Date("2026-11-27T02:00:00-06:00"),
  cierre: null,
  plazo:
    i === 0
      ? { n: 31, mediana: 6, p25: 5, p75: 8, minimo: 2, maximo: 20 }
      : { n: 2, mediana: 5, p25: 4, p75: 9, minimo: 4, maximo: 9 },
});

const de = (cambios: Partial<DatosDelCorreo> = {}) =>
  correoDeAlerta({
    secreto: SECRETO,
    sitio: "https://radar.example",
    alerta: {
      id: "alerta-1",
      nombre: "insumos de limpieza",
      departamentos: ["Guatemala", "Sacatepéquez"],
      frecuencia: "diaria",
      enlacesVersion: 3,
    },
    compras: Array.from({ length: 6 }, (_, i) => compra(i)),
    destinatarioId: "dest-1",
    creador: true,
    ahora: AHORA,
    ...cambios,
  });

const enlaces = (html: string) =>
  [...html.matchAll(/href="([^"]+)"/g)].map(
    (m) => new URL(m[1]!.replaceAll("&amp;", "&")),
  );

describe("correoDeAlerta", () => {
  it("asunto con número, nombre y fecha corta", () => {
    expect(de().asunto).toBe(
      "6 compras abiertas de insumos de limpieza · 28 nov",
    );
    expect(de({ compras: [compra(0)] }).asunto).toBe(
      "1 compra abierta de insumos de limpieza · 28 nov",
    );
  });

  it("tablas y estilos en línea, 600 px, sin imágenes ni cuentas regresivas", () => {
    const { html, texto } = de();
    expect(html).not.toMatch(/<style|class=|<img|<link|<script/i);
    expect(html).toContain("max-width:600px");
    expect(html).not.toContain("<b>");
    for (const parte of [html, texto]) {
      expect(parte).not.toMatch(
        /cierra (hoy|mañana)|te quedan|antes de que|la mitad/i,
      );
      expect(parte).toContain(
        "Cada mañana te mandamos las compras abiertas que todavía no te habíamos enviado, solo si hay.",
      );
      expect(parte).toContain("Guatemala y Sacatepéquez");
      expect(parte).toContain("(mediana) · entre 5 y 8 días · con 31 compras");
      expect(parte).toContain("sin datos suficientes · visto antes: de 4 a 9");
      expect(parte).toContain("Radar es independiente y no oficial.");
    }
    expect(texto).toContain("Compra directa con oferta electrónica");
  });

  it("todo enlace es https absoluto y con token donde toca", () => {
    const todos = enlaces(de().html);
    for (const url of todos) {
      expect(url.origin).toBe("https://radar.example");
      if (url.pathname.startsWith("/alertas/")) {
        expect(url.searchParams.get("t")).toBeTruthy();
      }
    }
    const token = (ruta: string) =>
      todos.find((u) => u.pathname === ruta)!.searchParams.get("t")!;
    expect(
      verificar(SECRETO, token("/alertas/respuesta"), "responder", AHORA)?.id,
    ).toBe("dest-1");
    expect(verificar(SECRETO, token("/alertas/baja"), "baja", AHORA)?.id).toBe(
      "dest-1",
    );
    expect(
      verificar(SECRETO, token("/alertas/pausar"), "pausar", AHORA),
    ).toEqual({ id: "alerta-1", version: 3 });
    expect(
      verificar(
        SECRETO,
        token("/oportunidades/alerta/editar"),
        "editar",
        AHORA,
      ),
    ).toEqual({ id: "alerta-1", version: 3 });
  });

  it("editar y pausar solo para quien la creó; la baja, para todos", () => {
    for (const creador of [true, false]) {
      const { html, texto, encabezados } = de({ creador });
      for (const parte of [html, texto]) {
        expect(parte.includes("Editar alerta")).toBe(creador);
        expect(parte.includes("Pausar una semana")).toBe(creador);
        expect(parte).toContain("Dejar de recibir");
      }
      expect(encabezados!["List-Unsubscribe"]).toMatch(
        /^<https:\/\/radar\.example\/api\/alertas\/baja\?t=[\w.-]+>$/,
      );
      expect(encabezados!["List-Unsubscribe-Post"]).toBe(
        "List-Unsubscribe=One-Click",
      );
    }
  });

  const igual = (i: number): CompraDeCorreo => ({
    ...compra(i),
    titulo: `SERVICIO DE CLORO 2; Evento ${670 + i}-2026.`,
    clave: "misma",
  });

  // Nombres reales del fixture de nov 2026.
  it("la unidad va una vez, y la entidad solo si es distinta", () => {
    const meta = (unidad: string | null, entidad: string | null) => {
      const { html, texto } = de({
        compras: [
          {
            ...compra(1),
            unidad,
            entidad,
            modalidad: "Cotización (Art. 38 LCE)",
          },
        ],
      });
      const linea = texto.split("\n").find((l) => l.endsWith("Cotización"))!;
      expect(html).toContain(`>${linea}</p>`);
      return linea;
    };
    expect(
      meta("MUNICIPALIDAD", "MUNICIPALIDAD DE SAN CRISTÓBAL CUCHO, SAN MARCOS"),
    ).toBe("Municipalidad de San Cristóbal Cucho, San Marcos · Cotización");
    expect(
      meta(
        "MUNICIPALIDAD DE SIPACAPA",
        "MUNICIPALIDAD DE SIPACAPA, SAN MARCOS",
      ),
    ).toBe("Municipalidad de Sipacapa, San Marcos · Cotización");
    expect(
      meta(
        "HOSPITAL GENERAL",
        "INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL -IGSS-",
      ),
    ).toBe(
      "Instituto Guatemalteco de Seguridad Social · Hospital General · Cotización",
    );
    expect(meta(null, null)).toBe("Cotización");
  });

  it("el pie enlaza a Privacidad", () => {
    const { html, texto } = de();
    expect(html).toContain('href="https://radar.example/privacidad"');
    expect(texto).toContain("Privacidad: https://radar.example/privacidad");
  });

  it("dos casi iguales van por separado", () => {
    const { html } = de({ compras: [igual(1), igual(2)] });
    expect(html).not.toContain("casi iguales");
    expect(html.match(/Ver detalle/g)).toHaveLength(2);
  });

  it("un grupo cuenta uno contra el máximo y no se parte", () => {
    const { html, texto, asunto } = de({
      compras: [
        ...Array.from({ length: 9 }, (_, i) => compra(i)),
        ...[20, 21, 22, 23].map(igual),
        compra(30),
      ],
    });
    expect(asunto).toContain("14 compras abiertas");
    expect(html.match(/<h2/g)).toHaveLength(10);
    expect(texto).toContain("Servicio de cloro 2\n");
    for (const n of [690, 691, 692, 693]) {
      expect(texto).toContain(`Evento ${n}-2026: https://`);
    }
    expect(html).toContain("Ver las 14 en Radar");
  });

  /** Con cierre el día `dia` de diciembre a las 8:00 a. m. */
  const conCierre = (
    i: number,
    dia: number,
    base = compra,
  ): CompraDeCorreo => ({
    ...base(i),
    cierre: new Date(`2026-12-${String(dia).padStart(2, "0")}T08:00:00-06:00`),
  });
  const plano = (t: string) => t.replace(/[\u00a0\u202f]/gu, " ");
  const CONFIRMAR = "confírmala en Guatecompras antes de ofertar";
  const CONSULTAR = "Si una compra no trae la fecha de cierre";

  it("cada compra con su cierre: la fecha, o dónde consultarla y el plazo", () => {
    const { html, texto } = de({ compras: [conCierre(1, 1), compra(0)] });
    for (const parte of [plano(html), plano(texto)]) {
      expect(parte).toContain("Cierra el 1 dic, 8:00 a. m.");
      expect(parte.match(/Fecha de cierre: consúltala/g)).toHaveLength(1);
      // El plazo habitual, solo en la que no trae fecha.
      expect(parte.match(/Plazo habitual:/g)).toHaveLength(1);
      expect(parte).toContain(CONFIRMAR);
      expect(parte).toContain(CONSULTAR);
      expect(parte).not.toMatch(/Cierra (hoy|mañana)|te quedan/);
    }
  });

  it("el cierre lleva el año si no es el del correo", () => {
    const cierre = new Date("2027-08-31T08:30:00-06:00");
    const { html, texto } = de({ compras: [{ ...compra(1), cierre }] });
    for (const parte of [html, texto]) {
      expect(plano(parte)).toContain("Cierra el 31 ago 2027, 8:30 a. m.");
    }
  });

  it("la nota solo habla de lo que trae el correo", () => {
    const con = de({ compras: [conCierre(1, 1)] }).texto;
    expect(con).toContain(CONFIRMAR);
    expect(con).not.toContain(CONSULTAR);
    const sin = de({ compras: [compra(1)] }).texto;
    expect(sin).not.toContain(CONFIRMAR);
    expect(sin).toContain(CONSULTAR);
  });

  it("la hora de presentación: solo si va una con fecha que no es compra directa", () => {
    const PRESENTACION =
      "La hora de presentación puede ser antes: revísala en Guatecompras.";
    const cotizacion = (c: CompraDeCorreo): CompraDeCorreo => ({
      ...c,
      modalidad: "Cotización (Art. 38 LCE)",
    });
    const con = de({ compras: [conCierre(1, 1), cotizacion(conCierre(2, 2))] });
    for (const parte of [con.html, con.texto]) {
      expect(parte.split(PRESENTACION)).toHaveLength(2);
    }
    for (const compras of [
      [conCierre(1, 1)],
      // La cotización no trae fecha.
      [conCierre(1, 1), cotizacion(compra(2))],
      // La cotización quedó fuera del correo por el tope.
      [
        ...Array.from({ length: 10 }, (_, i) => conCierre(i, 1)),
        cotizacion(conCierre(10, 2)),
      ],
    ]) {
      expect(de({ compras }).texto).not.toContain(PRESENTACION);
    }
  });

  it("casi iguales: «La primera cierra el…» si no cierran a la vez", () => {
    const grupo = (dias: number[]) =>
      plano(de({ compras: dias.map((d, i) => conCierre(i, d, igual)) }).texto);
    expect(grupo([1, 2, 2])).toContain(
      "La primera cierra el 1 dic, 8:00 a. m.",
    );
    expect(grupo([2, 2, 2])).toContain("Cierran el 2 dic, 8:00 a. m.");
  });

  it("dos casi iguales sueltas conservan su lugar por cierre", () => {
    const { texto } = de({
      compras: [
        conCierre(1, 1, igual),
        conCierre(5, 2),
        conCierre(2, 3, igual),
      ],
    });
    expect(plano(texto).match(/Cierra el \d+ dic/g)).toEqual([
      "Cierra el 1 dic",
      "Cierra el 2 dic",
      "Cierra el 3 dic",
    ]);
  });

  it("10 compras como máximo y «Ver las N» solo si hay más", () => {
    expect(de().html).not.toContain("Ver las");
    const muchas = de({
      compras: Array.from({ length: 12 }, (_, i) => compra(i)),
    });
    expect(muchas.html).toContain("Ver las 12 en Radar");
    expect(muchas.texto).toContain("Ver las 12 en Radar: https://");
    expect(muchas.html.match(/Ver detalle/g)).toHaveLength(10);
  });
});
