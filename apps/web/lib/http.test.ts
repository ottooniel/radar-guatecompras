import { afterEach, expect, it, vi } from "vitest";
import { describirFallo, registrarFallo } from "./http";

afterEach(() => {
  vi.restoreAllMocks();
});

it("registra nombre, código de Postgres y mensaje", () => {
  const error = Object.assign(
    new Error("canceling statement due to statement timeout"),
    { code: "57014" },
  );
  expect(describirFallo(error)).toBe(
    "Error 57014: canceling statement due to statement timeout",
  );
  const consola = vi.spyOn(console, "error").mockImplementation(() => {});
  registrarFallo("GET /api/search", error);
  expect(consola).toHaveBeenCalledWith(
    "No se pudo responder GET /api/search: Error 57014: canceling statement due to statement timeout",
  );
});

it("no deja pasar cadenas de conexión ni contraseñas", () => {
  const error = Object.assign(
    new Error(
      "connect failed postgres://postgres.abc:s3cr3t@aws-0.pooler.supabase.com:6543/postgres password=s3cr3t",
    ),
    { code: "ECONNREFUSED" },
  );
  const texto = describirFallo(error);
  expect(texto).toBe(
    "Error ECONNREFUSED: connect failed [url] password=[oculto]",
  );
  expect(texto).not.toContain("s3cr3t");
});

it("recorta mensajes largos y tolera lo que no es Error", () => {
  expect(describirFallo(new TypeError("x".repeat(500)))).toHaveLength(
    "TypeError: ".length + 301,
  );
  expect(describirFallo("texto")).toBe("Error desconocido");
  expect(describirFallo(Object.assign(new Error(""), { code: 7 }))).toBe(
    "Error",
  );
});
