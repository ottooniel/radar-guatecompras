import { expect, it } from "vitest";
import {
  aBusquedaGuardada,
  aParametros,
  busquedaDeAlerta,
  leerBusquedaGuardada,
  LIMITE_ALERTA,
} from "./busqueda-guardada";
import { leerBusqueda } from "./parametros";

function desdeUrl(texto: string) {
  const leido = leerBusqueda(new URLSearchParams(texto), "pagina");
  if (!leido.ok) {
    throw new Error(leido.error);
  }
  return leido.busqueda;
}

it("guarda los filtros sin página ni límite y sobrevive a JSON", () => {
  const guardada = aBusquedaGuardada(
    desdeUrl(
      "q=diésel&departamento=Petén&desde=2026-10-01&adjudicacion=1&pagina=3",
    ),
  );
  expect(guardada).toEqual({
    q: "diésel",
    departamento: "Petén",
    estado: null,
    modalidad: null,
    categoria: null,
    desde: "2026-10-01",
    hasta: null,
    soloAdjudicacion: true,
  });
  expect(guardada).not.toHaveProperty("pagina");
  expect(leerBusquedaGuardada(JSON.parse(JSON.stringify(guardada)))).toEqual({
    ok: true,
    busqueda: guardada,
  });
});

it("la alerta corre en la primera página con su propio tope", () => {
  const guardada = aBusquedaGuardada(desdeUrl("q=papel&pagina=7"));
  expect(busquedaDeAlerta(guardada)).toMatchObject({
    q: "papel",
    pagina: 1,
    limit: LIMITE_ALERTA,
  });
});

it("rechaza lo que la URL también rechazaría", () => {
  expect(leerBusquedaGuardada(null)).toMatchObject({ ok: false });
  expect(leerBusquedaGuardada(["q"])).toMatchObject({ ok: false });
  expect(leerBusquedaGuardada({ q: "x".repeat(201) })).toEqual({
    ok: false,
    error: "q admite hasta 200 caracteres",
  });
  expect(
    leerBusquedaGuardada({ desde: "2026-11-30", hasta: "2026-11-01" }),
  ).toMatchObject({ ok: false });
  expect(leerBusquedaGuardada({ desde: "2026-02-30" })).toMatchObject({
    ok: false,
  });
  expect(leerBusquedaGuardada({ soloAdjudicacion: "sí" })).toEqual({
    ok: false,
    error: "adjudicacion debe ser 1",
  });
});

it("ignora campos que ya no existen y vacíos", () => {
  expect(
    leerBusquedaGuardada({ q: "  ", municipio: "Flores", estado: "" }),
  ).toEqual({
    ok: true,
    busqueda: aBusquedaGuardada(desdeUrl("")),
  });
});

it("arma la misma URL que usa la web", () => {
  const guardada = aBusquedaGuardada(
    desdeUrl("q=escritorios&modalidad=Cotización&adjudicacion=1"),
  );
  expect(aParametros(guardada).toString()).toBe(
    "q=escritorios&modalidad=Cotizaci%C3%B3n&adjudicacion=1",
  );
});
