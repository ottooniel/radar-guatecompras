import { expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  obtenerPool: () => ({
    query: async () => {
      throw new Error("fallo de prueba");
    },
  }),
}));

import { GET as analisis } from "./analisis/route";
import { GET as detalleOportunidad } from "./oportunidades/[nog]/route";
import { GET as oportunidades } from "./oportunidades/route";
import { GET as buscar } from "./search/route";
import { GET as ficha } from "./tenders/[nog]/route";

it("la búsqueda responde 500 si la base falla", async () => {
  const respuesta = await buscar(
    new Request("http://localhost/api/search?q=diesel"),
  );
  expect(respuesta.status).toBe(500);
  expect(await respuesta.json()).toEqual({
    error: "No se pudo consultar la base",
  });
});

it("las oportunidades responden 500 si la base falla", async () => {
  const lista = await oportunidades(
    new Request("http://localhost/api/oportunidades"),
  );
  expect(lista.status).toBe(500);
  expect(await lista.json()).toEqual({ error: "No se pudo consultar la base" });
  const detalle = await detalleOportunidad(
    new Request("http://localhost/api/oportunidades/29956382"),
    { params: Promise.resolve({ nog: "29956382" }) },
  );
  expect(detalle.status).toBe(500);
  expect(await detalle.json()).toEqual({
    error: "No se pudo consultar la base",
  });
});

it("el análisis responde 500 si la base falla", async () => {
  const respuesta = await analisis(
    new Request("http://localhost/api/analisis?entidad=2342855"),
  );
  expect(respuesta.status).toBe(500);
  expect(await respuesta.json()).toEqual({
    error: "No se pudo consultar la base",
  });
});

it("la ficha responde 500 si la base falla", async () => {
  const respuesta = await ficha(new Request("http://localhost/api/tenders/1"), {
    params: Promise.resolve({ nog: "1" }),
  });
  expect(respuesta.status).toBe(500);
  expect(await respuesta.json()).toEqual({
    error: "No se pudo consultar la base",
  });
});
