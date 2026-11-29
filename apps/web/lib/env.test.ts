import { expect, it } from "vitest";
import { leerEntorno } from "./env";

it("acepta una cadena de Postgres y le quita espacios", () => {
  expect(
    leerEntorno({ DATABASE_URL: "  postgres://radar:radar@localhost/radar " }),
  ).toEqual({ DATABASE_URL: "postgres://radar:radar@localhost/radar" });
  expect(
    leerEntorno({ DATABASE_URL: "postgresql://u:p@h:6543/db" }).DATABASE_URL,
  ).toBe("postgresql://u:p@h:6543/db");
});

it("explica qué falta sin repetir el valor", () => {
  expect(() => leerEntorno({})).toThrow(/Falta DATABASE_URL/);
  expect(() => leerEntorno({ DATABASE_URL: "   " })).toThrow(
    /Falta DATABASE_URL/,
  );
  const secreta = "mysql://usuario:clave-secreta@host/db";
  let mensaje = "";
  try {
    leerEntorno({ DATABASE_URL: secreta });
  } catch (error) {
    mensaje = (error as Error).message;
  }
  expect(mensaje).toMatch(/debe empezar con postgres/);
  expect(mensaje).not.toContain("clave-secreta");
});
