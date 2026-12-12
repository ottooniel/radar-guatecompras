import { expect, it } from "vitest";
import robots from "./robots";

it("pide no rastrear /analisis ni la API y deja el resto", () => {
  const { rules } = robots();
  const regla = Array.isArray(rules) ? rules[0] : rules;
  expect(regla?.userAgent).toBe("*");
  expect(regla?.allow).toBe("/");
  expect(regla?.disallow).toEqual(["/analisis", "/api/"]);
});
