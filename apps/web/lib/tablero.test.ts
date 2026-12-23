import { expect, it, vi } from "vitest";
import { leerTablero } from "./tablero";

const mock = vi.hoisted(() => ({
  fecha: "2026-11-24",
  cifras: vi.fn(async () => ({ entidades: [] })),
}));
vi.mock("./actualizacion", () => ({
  leerActualizacionSegura: () => mock.fecha,
}));
vi.mock("./ahora", () => ({ leerAhora: () => new Date() }));
vi.mock("./db", () => ({
  obtenerPool: () => ({
    query: async () => ({ rows: [{ valor: "Compra directa" }] }),
  }),
}));
vi.mock("../../../packages/core/src/tablero-analisis", () => ({
  cifrasTablero: mock.cifras,
}));
vi.mock("@radar-guatecompras/core/oportunidades", () => ({
  buscarAbiertas: async () => ({ total: 3 }),
}));
vi.mock("@radar-guatecompras/core/analisis", () => ({
  SQL_OPCIONES: {},
  leerAnalisis: () => ({ ok: true, filtros: {} }),
  resumenAnalisis: async () => ({}),
  agruparPor: async () => ({ grupos: [] }),
}));
vi.mock("next/cache", () => ({
  unstable_cache: (
    fn: (...args: unknown[]) => Promise<unknown>,
    _key: string[],
    options: { revalidate: number },
  ) => {
    const cache = new Map<string, unknown>();
    return async (...args: unknown[]) => {
      expect(options.revalidate).toBe(86400);
      const key = JSON.stringify(args);
      if (!cache.has(key)) cache.set(key, await fn(...args));
      return cache.get(key);
    };
  },
}));

it("reintenta al fallar y reutiliza solo la misma carga y modalidad", async () => {
  mock.cifras.mockRejectedValueOnce(new Error("sin conexión"));
  await expect(leerTablero(null)).rejects.toThrow();
  await leerTablero(null);
  await leerTablero(null);
  expect(mock.cifras).toHaveBeenCalledTimes(2);
  expect(await leerTablero("inexistente")).toBeNull();
  await leerTablero("Compra directa");
  mock.fecha = "2026-11-25";
  await leerTablero("Compra directa");
  expect(mock.cifras).toHaveBeenCalledTimes(4);
});
