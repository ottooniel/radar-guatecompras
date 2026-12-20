import { describe, expect, it } from "vitest";
import {
  consultaDeTerminos,
  terminosDe,
  textoVisible,
  usaCualquiera,
} from "./consulta-or";

describe("consulta OR de la interfaz", () => {
  it("parte por coma, OR o salto", () => {
    expect(terminosDe("guantes, mascarillas")).toEqual([
      "guantes",
      "mascarillas",
    ]);
    expect(terminosDe("guantes OR mascarillas")).toEqual([
      "guantes",
      "mascarillas",
    ]);
  });

  it("arma AND o OR según el modo", () => {
    expect(consultaDeTerminos("guantes, mascarillas", false)).toBe(
      "guantes mascarillas",
    );
    expect(consultaDeTerminos("guantes, mascarillas", true)).toBe(
      "guantes OR mascarillas",
    );
  });

  it("muestra los términos sin el operador", () => {
    expect(usaCualquiera("guantes OR jeringas")).toBe(true);
    expect(textoVisible("guantes OR jeringas")).toBe("guantes, jeringas");
  });
});
