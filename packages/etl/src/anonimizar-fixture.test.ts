import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import {
  anonimizarPaquete,
  instantaneaEstable,
} from "../scripts/anonimizar-fixture.js";

const fixture = fileURLToPath(
  new URL("../test/fixtures/2026-11-muestra.json", import.meta.url),
);

interface Parte {
  name?: string;
  roles?: string[];
  address?: { streetAddress?: string };
  contactPoint?: { name?: string; email?: string; telephone?: string };
}

it("repite el mismo falso y no toca al comprador ni al proveedor", () => {
  const paquete = {
    records: [
      {
        compiledRelease: {
          buyer: { id: "GT-NIT-111", name: "MUNICIPALIDAD" },
          parties: [
            {
              identifier: { scheme: "GT-CISP", id: "111" },
              id: "GT-CISP-111",
              name: "MUNICIPALIDAD",
              roles: ["buyer"],
              address: {
                streetAddress: "CALLE REAL",
                region: "GUATEMALA",
                locality: "GUATEMALA",
              },
              contactPoint: {
                name: "MUNICIPALIDAD",
                email: "ana@muni.gob.gt",
                telephone: "24119595",
              },
              additionalContactPoints: [
                { name: "UNIDAD", email: "ana@muni.gob.gt" },
              ],
            },
            {
              identifier: { scheme: "GT-NIT", id: "857152K" },
              id: "GT-NIT-857152K",
              name: "PULUC,PEREZ,,JOSE,ISABEL",
              roles: ["awardComiteeMember"],
              address: {
                streetAddress: "SAN LUIS",
                region: "SACATEPEQUEZ",
                locality: "PASTORES",
              },
              contactPoint: {
                name: "PULUC,PEREZ,,JOSE,ISABEL",
                telephone: "46094409",
              },
            },
            {
              identifier: { scheme: "GT-NIT", id: "332917" },
              id: "GT-NIT-332917",
              name: "PROVEEDOR REAL",
              roles: ["supplier", "tenderer"],
              address: {
                streetAddress: "BODEGA",
                region: "GUATEMALA",
                locality: "MIXCO",
              },
              contactPoint: {
                name: "PROVEEDOR REAL",
                email: "ana@muni.gob.gt",
                telephone: "46094409",
                faxNumber: "22232307",
              },
            },
          ],
          tender: {
            title: "Útiles",
            documents: [{ url: "http://ejemplo.test/857152K@BASES.pdf" }],
          },
          awards: [{ supplier_id: "GT-NIT-332917", amount: 10.5 }],
        },
      },
    ],
  };

  const una = anonimizarPaquete(paquete);
  const otra = anonimizarPaquete(paquete);
  expect(otra).toEqual(una);
  expect(anonimizarPaquete(una)).toEqual(una);

  const partes = una.records[0]?.compiledRelease?.parties ?? [];
  const comprador = partes[0];
  const junta = partes[1];
  const proveedor = partes[2];
  expect(comprador).toMatchObject({
    name: "MUNICIPALIDAD",
    id: "GT-CISP-111",
    address: { streetAddress: "CALLE REAL", region: "GUATEMALA" },
    contactPoint: {
      name: "MUNICIPALIDAD",
      email: "contacto-1@ejemplo.invalid",
      telephone: "00001",
    },
    additionalContactPoints: [
      { name: "UNIDAD", email: "contacto-1@ejemplo.invalid" },
    ],
  });
  expect(junta).toMatchObject({
    name: "MIEMBRO DE JUNTA 1",
    id: "GT-NIT-FALSO1",
    identifier: { id: "FALSO1" },
    address: {
      streetAddress: "DIRECCIÓN DE PRUEBA",
      region: "SACATEPEQUEZ",
      locality: "PASTORES",
    },
    contactPoint: { name: "CONTACTO 1", telephone: "00002" },
  });
  expect(proveedor).toMatchObject({
    name: "PROVEEDOR REAL",
    id: "GT-NIT-332917",
    address: { region: "GUATEMALA", locality: "MIXCO" },
    contactPoint: {
      name: "CONTACTO 2",
      email: "contacto-1@ejemplo.invalid",
      telephone: "00002",
      faxNumber: "00003",
    },
  });
  const url = (
    una.records[0]?.compiledRelease?.tender?.documents as { url: string }[]
  )[0]?.url;
  expect(url).toBe("http://ejemplo.test/FALSO1@BASES.pdf");
  expect(instantaneaEstable(una)).toEqual(instantaneaEstable(paquete));
});

it("el fixture no trae correos reales ni nombres de la junta", async () => {
  const texto = await readFile(fixture, "utf8");
  const paquete = JSON.parse(texto) as {
    records: { compiledRelease?: { parties?: Parte[] } }[];
  };
  expect(paquete.records).toHaveLength(200);

  const ajenos = [
    ...texto.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g),
  ].filter((hallazgo) => !hallazgo[0].endsWith("@ejemplo.invalid"));
  for (const hallazgo of ajenos) {
    const antes = texto.slice(
      Math.max(0, hallazgo.index) - 120,
      hallazgo.index,
    );
    expect(antes).toMatch(/https?:\/\/[^"\s]*$/);
  }

  const juntas = paquete.records.flatMap(
    (record) =>
      record.compiledRelease?.parties?.filter((parte) =>
        parte.roles?.includes("awardComiteeMember"),
      ) ?? [],
  );
  expect(juntas.length).toBeGreaterThan(0);
  expect(
    juntas.every((parte) => /^MIEMBRO DE JUNTA \d+$/.test(parte.name ?? "")),
  ).toBe(true);

  const partes = paquete.records.flatMap(
    (record) => record.compiledRelease?.parties ?? [],
  );
  for (const parte of partes) {
    const comprador = parte.roles?.includes("buyer") === true;
    if (!comprador && parte.address?.streetAddress !== undefined) {
      expect(parte.address.streetAddress).toBe("DIRECCIÓN DE PRUEBA");
    }
    if (!comprador && parte.contactPoint?.name !== undefined) {
      expect(parte.contactPoint.name).toMatch(/^CONTACTO \d+$/);
    }
    if (parte.contactPoint?.email !== undefined) {
      expect(parte.contactPoint.email).toMatch(
        /^contacto-\d+@ejemplo\.invalid$/,
      );
    }
  }
});
