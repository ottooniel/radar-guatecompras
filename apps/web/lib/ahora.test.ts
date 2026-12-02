import { expect, it } from "vitest";
import { leerAhora } from "./ahora";

const RADAR_AHORA = "2026-11-24T12:00:00-06:00";

it("RADAR_AHORA fija la hora solo fuera de producción", () => {
  expect(
    leerAhora({ NODE_ENV: "development", RADAR_AHORA }).toISOString(),
  ).toBe("2026-11-24T18:00:00.000Z");
  for (const fuente of [
    { NODE_ENV: "production", RADAR_AHORA },
    { NODE_ENV: "development" },
    { NODE_ENV: "development", RADAR_AHORA: " " },
  ]) {
    expect(Math.abs(leerAhora(fuente).getTime() - Date.now())).toBeLessThan(
      5_000,
    );
  }
  expect(() =>
    leerAhora({ NODE_ENV: "development", RADAR_AHORA: "ayer" }),
  ).toThrow(/ISO 8601/);
});
