import { expect, it } from "vitest";
import { leerAnalisis } from "./analisis";
import { recortar } from "./formato";
import { leerBandeja, leerBusqueda, leerNog } from "./parametros";

it("la página fija 20 resultados e ignora limit", () => {
  const leido = leerBusqueda(
    new URLSearchParams("q=diesel&limit=500&pagina=2"),
    "pagina",
  );
  expect(leido).toMatchObject({
    ok: true,
    busqueda: { q: "diesel", pagina: 2, limit: 20, soloAdjudicacion: false },
  });
});

it("la API rechaza limit fuera de 1 a 50", () => {
  const alto = leerBusqueda(new URLSearchParams("limit=500"), "api");
  const bajo = leerBusqueda(new URLSearchParams("limit=0"), "api");
  expect(alto).toEqual({
    ok: false,
    error: "limit debe ser un entero entre 1 y 50",
  });
  expect(bajo).toEqual({
    ok: false,
    error: "limit debe ser un entero entre 1 y 50",
  });
});

it("la API usa 20 si no viene limit y acepta 5", () => {
  expect(leerBusqueda(new URLSearchParams("q=diesel"), "api")).toMatchObject({
    ok: true,
    busqueda: { q: "diesel", limit: 20, pagina: 1 },
  });
  expect(
    leerBusqueda(new URLSearchParams("q=diesel&limit=5"), "api"),
  ).toMatchObject({
    ok: true,
    busqueda: { limit: 5 },
  });
});

it("rechaza fechas imposibles, el rango invertido y un parámetro repetido", () => {
  expect(leerBusqueda(new URLSearchParams("desde=2026-02-31"), "api")).toEqual({
    ok: false,
    error: "desde debe ser una fecha real en formato AAAA-MM-DD",
  });
  expect(
    leerBusqueda(
      new URLSearchParams("desde=2026-11-20&hasta=2026-11-01"),
      "api",
    ),
  ).toEqual({
    ok: false,
    error: "La fecha desde no puede ser posterior a hasta",
  });
  const repetido = new URLSearchParams();
  repetido.append("q", "diesel");
  repetido.append("q", "papel");
  expect(leerBusqueda(repetido, "api")).toEqual({
    ok: false,
    error: "El parámetro q va una sola vez",
  });
});

it("solo cuenta adjudicacion=1 y exige un NOG entero", () => {
  expect(
    leerBusqueda(new URLSearchParams("adjudicacion=1"), "api"),
  ).toMatchObject({ ok: true, busqueda: { soloAdjudicacion: true, q: null } });
  expect(leerBusqueda(new URLSearchParams("adjudicacion=si"), "api")).toEqual({
    ok: false,
    error: "adjudicacion debe ser 1",
  });
  expect(leerNog("900000001")).toEqual({ ok: true, nog: "900000001" });
  expect(leerNog("0").ok).toBe(false);
  expect(leerNog("12a").ok).toBe(false);
});

it("bandeja: departamento repetible y con nombre oficial", () => {
  expect(
    leerBandeja(
      new URLSearchParams(
        "q= cloro detergente &departamento=guatemala&departamento=SACATEPEQUEZ&departamento=Guatemala&excluir=",
      ),
    ),
  ).toEqual({
    ok: true,
    busqueda: {
      q: "cloro detergente",
      departamentos: ["Guatemala", "Sacatepéquez"],
      excluir: null,
      rubros: [],
      unidades: [],
      modalidades: [],
      vista: "nuevas",
      orden: "relevancia",
      nogs: [],
      grupo: null,
      pagina: 1,
    },
  });
});

it("bandeja: grupo de casi iguales es un NOG", () => {
  expect(leerBandeja(new URLSearchParams("grupo=30576954"))).toMatchObject({
    ok: true,
    busqueda: { grupo: "30576954" },
  });
  expect(leerBandeja(new URLSearchParams("grupo=abc"))).toEqual({
    ok: false,
    error: "Revisa el grupo de compras casi iguales",
  });
});

it("bandeja: sin búsqueda abre en todas", () => {
  expect(leerBandeja(new URLSearchParams("q=%20"))).toMatchObject({
    ok: true,
    busqueda: { q: null, vista: "todas" },
  });
  expect(
    leerBandeja(new URLSearchParams("vista=guardadas&nog=1,22")),
  ).toMatchObject({ ok: true, busqueda: { nogs: ["1", "22"] } });
});

it.each([
  `q=${"x".repeat(201)}`,
  "q=%00",
  "q=a&q=b",
  "departamento=Chiapas",
  "vista=otra",
  "pagina=0",
  "pagina=1.5",
  "pagina=x",
  "nog=1,a",
  "nog=9999999999999999999",
])("bandeja: rechaza %s", (consulta) => {
  expect(leerBandeja(new URLSearchParams(consulta))).toMatchObject({
    ok: false,
  });
});

it.each([
  ["vista=foo", "La pestaña “foo” no existe"],
  ["q=a&q=b", "El enlace trae dos veces la búsqueda"],
  ["departamento=Chiapas", "El departamento “Chiapas” no es uno de los 22"],
  ["modalidad=directa", "La modalidad “directa” no existe"],
  ["modalidad=cotizacion&modalidad=x", "La modalidad “x” no existe"],
  ["pagina=0", "La página va de la 1 a la 1000"],
  [`excluir=${"x".repeat(201)}`, "Lo que excluyes admite hasta 200 caracteres"],
  ["q=%00", "Revisa la búsqueda"],
])("bandeja: %s se explica sin nombres de parámetros", (consulta, error) => {
  expect(leerBandeja(new URLSearchParams(consulta))).toEqual({
    ok: false,
    error,
  });
});

it("la API rechaza el carácter nulo en los campos de texto libre", () => {
  const casos: [string, string][] = [
    ["q", "Revisa la búsqueda"],
    ["departamento", "Revisa el departamento"],
    ["estado", "Revisa el estado"],
    ["modalidad", "Revisa la modalidad"],
    ["categoria", "Revisa la categoría"],
  ];
  for (const [campo, error] of casos) {
    const search = new URLSearchParams();
    search.set(campo, "cloro\0");
    expect(leerBusqueda(search, "api")).toEqual({ ok: false, error });
  }
  expect(leerBandeja(new URLSearchParams({ q: "cloro\0" }))).toEqual({
    ok: false,
    error: "Revisa la búsqueda",
  });
});

it("bandeja: hasta 22 departamentos", () => {
  const search = new URLSearchParams();
  for (let i = 0; i < 23; i += 1) {
    search.append("departamento", "Guatemala");
  }
  expect(leerBandeja(search)).toEqual({
    ok: false,
    error: "Se pueden elegir hasta 22 departamentos",
  });
});

it("los mensajes que repiten la URL cortan el valor a 40 caracteres", () => {
  const largo = "x".repeat(300);
  const cortado = `${"x".repeat(40)}…`;
  expect(leerBandeja(new URLSearchParams({ departamento: largo }))).toEqual({
    ok: false,
    error: `El departamento “${cortado}” no es uno de los 22`,
  });
  expect(leerBandeja(new URLSearchParams({ vista: largo }))).toEqual({
    ok: false,
    error: `La pestaña “${cortado}” no existe`,
  });
  expect(leerAnalisis(new URLSearchParams({ pestana: largo }))).toEqual({
    ok: false,
    error: `La pestaña “${cortado}” no existe`,
  });
  expect(recortar("corto")).toBe("corto");
});

it("bandeja: modalidad repetible, con valores cortos", () => {
  expect(
    leerBandeja(
      new URLSearchParams(
        "modalidad=cotizacion&modalidad=compra-directa&modalidad=cotizacion&modalidad=",
      ),
    ),
  ).toMatchObject({
    ok: true,
    busqueda: { modalidades: ["cotizacion", "compra-directa"] },
  });
});

it("bandeja: rubro y unidad repetibles, hasta 10 de cada uno", () => {
  const leido = leerBandeja(
    new URLSearchParams("rubro=A&rubro=A&unidad=6-1&unidad=212-4"),
  );
  expect(leido.ok && leido.busqueda).toMatchObject({
    rubros: ["A"],
    unidades: ["6-1", "212-4"],
    vista: "nuevas",
  });
  const once = Array.from({ length: 11 }, (_, i) => `unidad=${i}`).join("&");
  expect(leerBandeja(new URLSearchParams(once))).toEqual({
    ok: false,
    error: "Se pueden elegir hasta 10 unidades",
  });
});

it("bandeja v6.2: con búsqueda la página puede abrir en «todas»", () => {
  const search = new URLSearchParams("q=cloro");
  expect(leerBandeja(search)).toMatchObject({
    busqueda: { vista: "nuevas", orden: "relevancia" },
  });
  expect(leerBandeja(search, "todas")).toMatchObject({
    busqueda: { vista: "todas" },
  });
  expect(
    leerBandeja(new URLSearchParams("q=cloro&vista=nuevas"), "todas"),
  ).toMatchObject({ busqueda: { vista: "nuevas" } });
  expect(leerBandeja(new URLSearchParams("orden=cierre"))).toMatchObject({
    ok: true,
    busqueda: { orden: "cierre" },
  });
  expect(leerBandeja(new URLSearchParams("orden=fecha"))).toMatchObject({
    ok: false,
  });
});
