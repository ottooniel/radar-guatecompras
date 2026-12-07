import { expect, it } from "vitest";
import { describirFallo, limpiarMensaje } from "./fallos";

it("quita la cadena de conexión y la contraseña", () => {
  const mensaje =
    "no se pudo conectar a postgres://usuario:clave@host/db (password=clave)";
  expect(limpiarMensaje(mensaje)).toBe(
    "no se pudo conectar a [url] (password=[oculto]",
  );
  const texto = describirFallo(
    Object.assign(new Error(mensaje), { code: "ECONNREFUSED" }),
  );
  expect(texto).toBe(
    "Error ECONNREFUSED: no se pudo conectar a [url] (password=[oculto]",
  );
  expect(texto).not.toContain("clave@");
  expect(texto).not.toContain("usuario");
});
