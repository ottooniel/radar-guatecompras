import {
  COLUMNAS_CSV,
  COLUMNAS_CSV_ADJUDICACION,
} from "@radar-guatecompras/core/analisis";
import { COLUMNAS_CSV_GRUPO } from "@radar-guatecompras/core/compras-cercanas";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cerrarPool } from "@/lib/db";
import { CACHE_PUBLICO } from "@/lib/http";
import { crearBaseConFixture } from "../../../../../../test/base-fixture";
import { GET } from "./route";

const databaseUrl = process.env.DATABASE_URL;

if (process.env.CI === "true" && (databaseUrl ?? "") === "") {
  throw new Error("En CI hace falta DATABASE_URL para probar el CSV");
}

/** Filas de un CSV (RFC 4180): comillas dobles y comas dentro de comillas. */
function leerCsv(texto: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = "";
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') {
        celda += '"';
        i++;
      } else if (c === '"') {
        comillas = false;
      } else {
        celda += c;
      }
    } else if (c === '"') {
      comillas = true;
    } else if (c === ",") {
      fila.push(celda);
      celda = "";
    } else if (c === "\r" && texto[i + 1] === "\n") {
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = "";
      i++;
    } else {
      celda += c;
    }
  }
  return filas;
}

type Fila = Record<
  | (typeof COLUMNAS_CSV)[number]
  | (typeof COLUMNAS_CSV_ADJUDICACION)[number]
  | (typeof COLUMNAS_CSV_GRUPO)[number],
  string
>;

const GRUPO_CAMIP = "U52-154-P735442-C10578-20261118";

/** Encabezado y filas como objetos, sin el BOM ni las dos líneas de arriba. */
function tabla(texto: string): Fila[] {
  const [, , encabezado = [], ...filas] = leerCsv(texto.replace(/^\uFEFF/, ""));
  return filas.map(
    (f) =>
      Object.fromEntries(encabezado.map((col, i) => [col, f[i] ?? ""])) as Fila,
  );
}

async function pedir(consulta: string) {
  const respuesta = await GET(
    new Request(`http://localhost/analisis/csv${consulta}`),
  );
  const bytes = new Uint8Array(await respuesta.arrayBuffer());
  return { respuesta, bytes, texto: new TextDecoder().decode(bytes) };
}

describe.skipIf(databaseUrl === undefined)("GET /analisis/csv", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = await crearBaseConFixture(
      databaseUrl!,
      "radar_csv_test",
    );
  }, 120_000);

  afterAll(async () => {
    await cerrarPool();
    process.env.DATABASE_URL = databaseUrl;
  });

  it("UTF-8 con BOM, corte y filtros arriba, una fila por proceso", async () => {
    const { respuesta, bytes, texto } = await pedir(
      "?codigo_igss=10578&pestana=unidad",
    );
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("cache-control")).toBe(CACHE_PUBLICO);
    expect(respuesta.headers.get("content-type")).toBe(
      "text/csv; charset=utf-8",
    );
    expect(respuesta.headers.get("content-disposition")).toMatch(
      /^attachment; filename="radar-analisis-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lineas = texto
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\r\n");
    expect(lineas[0]).toMatch(/^"# Radar Guatecompras\. Datos al /);
    expect(lineas[1]).toBe("# Filtros: codigo_igss=10578");
    expect(lineas[2]).toMatch(/^Número,Tipo,ocid,Qué se compró,/);
    // El fixture tiene 6 procesos adjudicados con el código 10578.
    expect(lineas).toHaveLength(3 + 6);
    expect(lineas.slice(3).every((l) => /^\d+,NOG,ocds-/.test(l))).toBe(true);
  });

  it("sin filtros lo dice; el tramo de días sí cuenta", async () => {
    expect((await pedir("")).texto.split("\r\n")[1]).toMatch(
      /^# Filtros: ninguno/,
    );
    expect((await pedir("?dias=0-7")).texto.split("\r\n")[1]).toBe(
      "# Filtros: dias=0-7",
    );
  });

  it("pestana y pagina se ignoran, aunque no sean válidas", async () => {
    const base = await pedir("?codigo_igss=10578");
    for (const extra of ["&pagina=1e1&pestana=otra", "&pagina=999"]) {
      const { respuesta, texto } = await pedir(`?codigo_igss=10578${extra}`);
      expect(respuesta.status).toBe(200);
      expect(texto).toBe(base.texto);
    }
  });

  it("filtro inválido: 400 con el error", async () => {
    const { respuesta } = await pedir("?codigo_igss=abc");
    expect(respuesta.status).toBe(400);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");
  });

  it("?por=otra-cosa: 400 con un mensaje legible", async () => {
    const { respuesta, texto } = await pedir("?por=otra-cosa");
    expect(respuesta.status).toBe(400);
    expect(JSON.parse(texto)).toMatchObject({
      error: "El formato de CSV “otra-cosa” no existe",
    });
  });

  it("línea 1 de los dos: corte, universo y las dos aclaraciones", async () => {
    for (const por of ["", "?por=adjudicacion"]) {
      const linea = leerCsv(
        (await pedir(por)).texto.replace(/^\uFEFF/, ""),
      )[0]?.[0];
      expect(linea).toMatch(/^# Radar Guatecompras\. Datos al .+\./);
      expect(linea).toContain(
        "Incluye todos los procesos adjudicados que cumplen los filtros, tengan o no cierre de ofertas deducido.",
      );
      expect(linea).toContain(
        "Adjudicado es el monto publicado en Guatecompras; no confirma que se haya pagado (eso está en SICOIN).",
      );
      expect(linea).toContain(
        "Radar no lee documentos PDF (bases, actas, facturas).",
      );
    }
  });

  it("por proceso: columnas nuevas en orden y proveedor del NOG 32132468", async () => {
    const { texto } = await pedir("");
    expect(leerCsv(texto.replace(/^\uFEFF/, ""))[2]).toEqual([
      "Número",
      "Tipo",
      "ocid",
      "Qué se compró",
      "Estado",
      "Unidad",
      "Entidad",
      "Departamento",
      "Modalidad",
      "Código IGSS",
      "Publicado",
      "Cierre de ofertas (deducido)",
      "Adjudicación",
      "NIT del proveedor",
      "Proveedor",
      "Días en evaluación",
      "Ofertas",
      "Oferta más baja (GTQ)",
      "Oferta más alta (GTQ)",
      "Adjudicado (GTQ)",
      "Grupo de compras cercanas (mismo día)",
      "Grupo de compras cercanas (7 días)",
    ]);
    const filas = tabla(texto);
    // Todos los adjudicados del fixture, 10 de ellos sin cierre deducido.
    expect(filas).toHaveLength(38);
    expect(filas.filter((f) => f["Días en evaluación"] === "")).toHaveLength(
      10,
    );
    expect(filas.find((f) => f["Número"] === "32132468")).toMatchObject({
      "NIT del proveedor": "735442",
      Proveedor: "CENTRO DISTRIBUIDOR SOCIEDAD ANONIMA",
      Modalidad: "Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)",
      "Adjudicado (GTQ)": "88972.80",
      "Grupo de compras cercanas (mismo día)": GRUPO_CAMIP,
      "Grupo de compras cercanas (7 días)": GRUPO_CAMIP,
    });
    expect(filas.find((f) => f["Número"] === "31219187")).toMatchObject({
      "Grupo de compras cercanas (mismo día)": "",
      "Grupo de compras cercanas (7 días)": "",
    });
    // Varios proveedores: separados por « | », mismo orden en las dos.
    const varios = filas.filter((f) => f["NIT del proveedor"].includes(" | "));
    expect(varios).toHaveLength(1);
    for (const f of varios) {
      expect(f["NIT del proveedor"].split(" | ")).toHaveLength(
        f.Proveedor.split(" | ").length,
      );
    }
  });

  it("por adjudicación: la suma por NOG es el adjudicado, sin inhabilitadas", async () => {
    const procesos = tabla((await pedir("")).texto);
    const { respuesta, texto } = await pedir("?por=adjudicacion");
    expect(respuesta.headers.get("content-disposition")).toMatch(
      /filename="radar-adjudicaciones-\d{4}-\d{2}-\d{2}\.csv"/,
    );
    expect(leerCsv(texto.replace(/^\uFEFF/, ""))[2]).toEqual([
      "Número",
      "Tipo",
      "Publicado",
      "Adjudicación",
      "Entidad",
      "Unidad",
      "Departamento",
      "Modalidad",
      "Código IGSS",
      "Qué se compró",
      "NIT del proveedor",
      "Proveedor",
      "Monto de esta adjudicación (GTQ)",
      "Grupo de compras cercanas (mismo día)",
      "Grupo de compras cercanas (7 días)",
    ]);
    const filas = tabla(texto);
    // En centavos para sumar sin error de coma flotante.
    const centavos = (v: string) => Math.round(Number(v) * 100);
    const suma = new Map<string, number>();
    for (const f of filas) {
      const monto = f["Monto de esta adjudicación (GTQ)"];
      suma.set(f["Número"], (suma.get(f["Número"]) ?? 0) + centavos(monto));
    }
    expect([...suma.keys()].sort()).toEqual(
      procesos.map((p) => p["Número"]).sort(),
    );
    for (const p of procesos) {
      expect(suma.get(p["Número"])).toBe(centavos(p["Adjudicado (GTQ)"]));
    }
    // Las cuatro adjudicaciones «Inhabilitado» del fixture no salen.
    const inhabilitadas = [
      "32508158 3306224",
      "32504756 26521318",
      "32571070 330388",
      "32474237 63621320",
    ];
    for (const f of filas) {
      expect(inhabilitadas).not.toContain(
        `${f["Número"]} ${f["NIT del proveedor"]}`,
      );
    }
    // Una fila por cada proveedor que lista el CSV por proceso.
    expect(filas.length).toBe(
      procesos.reduce(
        (n, p) => n + p["NIT del proveedor"].split(" | ").length,
        0,
      ),
    );
  });

  it("?por=grupo: una fila por compra; la suma del grupo es la de sus filas", async () => {
    const { respuesta, texto } = await pedir("?por=grupo&ventana=7");
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("content-disposition")).toMatch(
      /filename="radar-compras-cercanas-\d{4}-\d{2}-\d{2}\.csv"/,
    );
    expect(texto.split("\r\n")[1]).toBe("# Filtros: ventana=7");
    const filas = tabla(texto);
    expect(filas).toHaveLength(10);
    const centavos = (v: string) => Math.round(Number(v) * 100);
    const suma = new Map<string, number>();
    for (const f of filas) {
      const g = f["Grupo de compras cercanas"];
      suma.set(
        g,
        (suma.get(g) ?? 0) + centavos(f["Monto de esta adjudicación (GTQ)"]),
      );
      expect(f["Grupo de compras cercanas (7 días)"]).toBe(g);
    }
    for (const f of filas) {
      expect(suma.get(f["Grupo de compras cercanas"])).toBe(
        centavos(f["Suma del grupo (GTQ)"]),
      );
    }
    expect(suma.get(GRUPO_CAMIP)).toBe(53_383_680);
    const uno = tabla((await pedir(`?por=grupo&grupo=${GRUPO_CAMIP}`)).texto);
    expect(uno.map((f) => f["Número"])).toEqual([
      "32132468",
      "32132794",
      "32132999",
      "32190425",
      "32190808",
      "32191847",
    ]);
  });

  it("grupo= sin por=grupo: 400 legible", async () => {
    const { respuesta, texto } = await pedir(`?grupo=${GRUPO_CAMIP}`);
    expect(respuesta.status).toBe(400);
    expect(JSON.parse(texto).error).toBe(
      "El grupo solo va en el CSV de compras cercanas",
    );
  });

  it("?por=grupo con un grupo que no está en esa ventana: 404 que pide revisar la ventana", async () => {
    const { respuesta, texto } = await pedir(
      "?por=grupo&grupo=U1-P1-C0-20260101&ventana=7",
    );
    expect(respuesta.status).toBe(404);
    expect(JSON.parse(texto).error).toBe(
      "No hay un grupo U1-P1-C0-20260101 con ventana=7. Revisa la ventana: el mismo grupo puede existir solo con ventana=0.",
    );
  });

  it("?por=grupo con un grupo mal escrito: 400 legible", async () => {
    const { respuesta, texto } = await pedir("?por=grupo&grupo=x");
    expect(respuesta.status).toBe(400);
    expect(JSON.parse(texto).error).toMatch(/^Revisa el grupo/);
  });
});
