import { describe, expect, it } from "vitest";
import { leerTamanoUi, paginasDe, TAMANO_UI_OMISION } from "./pagina-ui";

describe("tamaño de página de la interfaz", () => {
  it("omite o un valor raro vuelve a 10", () => {
    expect(leerTamanoUi(null)).toBe(TAMANO_UI_OMISION);
    expect(leerTamanoUi("7")).toBe(10);
    expect(leerTamanoUi("20")).toBe(20);
    expect(leerTamanoUi("50")).toBe(50);
  });

  it("cuenta las páginas", () => {
    expect(paginasDe(0, 10)).toBe(1);
    expect(paginasDe(10, 10)).toBe(1);
    expect(paginasDe(11, 10)).toBe(2);
  });
});
