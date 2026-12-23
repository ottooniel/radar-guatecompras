import { expect, it, vi } from "vitest";
import { leerTablero } from "./tablero";

const mock = vi.hoisted(() => ({
  activas: 0,
  maximo: 0,
  async query() {
    mock.activas++;
    mock.maximo = Math.max(mock.maximo, mock.activas);
    await Promise.resolve();
    mock.activas--;
    return { rows: [{ valor: "Compra directa" }] };
  },
  fecha: "2026-11-24",
  cifras: vi.fn(async () => {
    await mock.query();
    return { entidades: [], modalidades: [{ clave: "Compra directa", n: 1 }] };
  }),
}));
vi.mock("./actualizacion", () => ({
  leerActualizacionSegura: () => mock.fecha,
}));
vi.mock("./ahora", () => ({ leerAhora: () => new Date() }));
vi.mock("./db", () => ({
  obtenerPool: () => ({
    query: mock.query,
  }),
}));
vi.mock("../../../packages/core/src/tablero-analisis", () => ({
  cifrasTablero: mock.cifras,
}));
vi.mock("@radar-guatecompras/core/oportunidades", () => ({
  buscarAbiertas: async (db: typeof mock) => {
    await Promise.all([db.query(), db.query()]);
    return { total: 3 };
  },
}));
vi.mock("@radar-guatecompras/core/analisis", () => ({
  leerAnalisis: () => ({ ok: true, filtros: {} }),
  resumenAnalisis: mock.query,
  agruparPor: async () => {
    await mock.query();
    return { grupos: [] };
  },
}));
vi.mock("next/cache", () => ({
  unstable_cache: (
    fn: (...args: unknown[]) => Promise<unknown>,
    keyParts: string[],
    options: { revalidate: number },
  ) => {
    const cache = new Map<string, unknown>();
    return async (...args: unknown[]) => {
      expect(options.revalidate).toBe(
        keyParts[0] === "abiertas-tablero" ? 600 : 86400,
      );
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
  expect(mock.maximo).toBe(1);
  expect(mock.cifras).toHaveBeenCalledTimes(2);
  expect(await leerTablero("inexistente")).toBeNull();
  await leerTablero("Compra directa");
  mock.fecha = "2026-11-25";
  await leerTablero("Compra directa");
  expect(mock.cifras).toHaveBeenCalledTimes(5);
});
