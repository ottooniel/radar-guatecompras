import { describe, expect, it } from "vitest";
import {
  CATEGORIAS,
  categoriaDeUnspsc,
  prefijosCategoria,
} from "./categorias.js";

describe("categoriaDeUnspsc", () => {
  it("deduce el rubro por segmento", () => {
    expect(categoriaDeUnspsc("51101500")).toBe("Salud e insumos hospitalarios");
    expect(categoriaDeUnspsc("47131700")).toBe(
      "Limpieza, fumigación y artículos afines",
    );
    expect(categoriaDeUnspsc("15101505")).toBe(
      "Transporte, repuestos y combustibles",
    );
  });

  it("la familia manda sobre el segmento", () => {
    expect(categoriaDeUnspsc("80141600")).toBe("Publicidad, campañas y vallas");
    expect(categoriaDeUnspsc("81111500")).toBe(
      "Computación y telecomunicaciones",
    );
    expect(categoriaDeUnspsc("80111600")).toBe(
      "Otros tipos de bienes o servicios",
    );
  });

  it("sin código válido no deduce nada", () => {
    expect(categoriaDeUnspsc(null)).toBeNull();
    expect(categoriaDeUnspsc("")).toBeNull();
    expect(categoriaDeUnspsc("ABC")).toBeNull();
  });

  it("solo usa las 15 categorías de Guatecompras", () => {
    const validas = new Set<string>(CATEGORIAS);
    expect(CATEGORIAS).toHaveLength(15);
    for (const { categoria } of prefijosCategoria()) {
      expect(validas.has(categoria)).toBe(true);
    }
  });
});
