import { Client } from "pg";
import { expect, it } from "vitest";
import { CA_SUPABASE_2021 } from "./ca-supabase";
import { opcionesDeConexion, opcionesTls } from "./conexion";

const POOLER =
  "postgres://radar_web.proyecto:secret@aws-1-us-east-2.pooler.supabase.com:6543/postgres";

it("verify-full en Supabase usa la CA de Supabase y comprueba el host", () => {
  const opciones = opcionesTls(`${POOLER}?sslmode=verify-full`);
  expect(opciones.connectionString).toBe(POOLER);
  expect(opciones.ssl).toEqual({
    ca: CA_SUPABASE_2021,
    rejectUnauthorized: true,
  });
});

it("pg no pisa la CA con la cadena", () => {
  const client = new Client(
    opcionesDeConexion(`${POOLER}?sslmode=verify-full`, "prueba"),
  );
  const ssl = parametros(client).ssl;
  expect(ssl).toMatchObject({ ca: CA_SUPABASE_2021, rejectUnauthorized: true });
});

it.each(["require", "verify-ca"])("sslmode=%s también verifica", (modo) => {
  expect(opcionesTls(`${POOLER}?sslmode=${modo}`).ssl).toMatchObject({
    rejectUnauthorized: true,
  });
});

it("sin sslmode, Supabase exige TLS verificado", () => {
  expect(opcionesTls(POOLER).ssl).toMatchObject({ rejectUnauthorized: true });
});

it("quita sslrootcert para no leer archivos del disco", () => {
  const opciones = opcionesTls(
    `${POOLER}?sslmode=verify-full&sslrootcert=/tmp/ca.crt&options=-c%20x%3D1`,
  );
  expect(opciones.connectionString).toBe(`${POOLER}?options=-c+x%3D1`);
});

it("sslmode=no-verify se respeta como vuelta atrás", () => {
  const url = `${POOLER}?sslmode=no-verify`;
  const opciones = opcionesTls(url);
  expect(opciones).toEqual({ connectionString: url });
  const client = new Client(opcionesDeConexion(url, "prueba"));
  expect(parametros(client).ssl).toMatchObject({ rejectUnauthorized: false });
});

it("hosts que no son de Supabase quedan igual", () => {
  const local = "postgres://radar:radar@localhost:5432/radar";
  expect(opcionesTls(local)).toEqual({ connectionString: local });
  const otro = "postgres://u:p@db.example.com:5432/x?sslmode=verify-full";
  expect(opcionesTls(otro)).toEqual({ connectionString: otro });
});

it("un dominio parecido no recibe la CA", () => {
  const url = "postgres://u:p@supabase.com.example.org:5432/x";
  expect(opcionesTls(url)).toEqual({ connectionString: url });
});

it("el puerto 6543 sigue con una sola conexión", () => {
  expect(opcionesDeConexion(`${POOLER}?sslmode=verify-full`, "x").max).toBe(1);
});

function parametros(client: Client): {
  ssl?: { rejectUnauthorized?: boolean; ca?: string } | false;
} {
  return (
    client as unknown as {
      connectionParameters: {
        ssl?: { rejectUnauthorized?: boolean; ca?: string } | false;
      };
    }
  ).connectionParameters;
}
