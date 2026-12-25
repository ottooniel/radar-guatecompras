import { afterEach, expect, it, vi } from "vitest";
import robots from "./robots";

it("pide no rastrear /analisis ni la API y deja el resto", () => {
  const { rules } = robots();
  const regla = Array.isArray(rules) ? rules[0] : rules;
  expect(regla?.userAgent).toBe("*");
  expect(regla?.allow).toBe("/");
  expect(regla?.disallow).toEqual(["/analisis", "/api/"]);
});

afterEach(() => vi.unstubAllEnvs());

it("anuncia el sitemap con SITIO_URL y no lo inventa sin ella", () => {
  vi.stubEnv("SITIO_URL", "https://radar.example");
  expect(robots().sitemap).toBe("https://radar.example/sitemap.xml");
  vi.stubEnv("SITIO_URL", "");
  expect(robots().sitemap).toBeUndefined();
});
