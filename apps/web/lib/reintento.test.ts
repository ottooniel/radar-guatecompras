import { describe, expect, it } from "vitest";
import { marcarReintento, planReintento, VIGENCIA_MARCA_MS } from "./reintento";

function almacen() {
  const datos = new Map<string, string>();
  return {
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, v),
  };
}

describe("reintento automático tras un error", () => {
  const url = "/oportunidades?q=cloro";

  it("la primera falla reintenta sola una vez; la segunda deja el botón", () => {
    const sesion = almacen();
    expect(planReintento(sesion, url, 1_000)).toBe("auto");
    // A los 2 s, al reintentar, se marca la URL.
    marcarReintento(sesion, url, 3_000);
    // Vuelve a fallar: botón, y sigue el botón en fallas seguidas (sin bucle).
    expect(planReintento(sesion, url, 3_500)).toBe("boton");
    expect(planReintento(sesion, url, 9_000)).toBe("boton");
    // Otra URL tiene su propio reintento.
    expect(planReintento(sesion, "/analisis", 3_500)).toBe("auto");
  });

  it("una carga posterior vuelve a tener su reintento", () => {
    const sesion = almacen();
    marcarReintento(sesion, url, 0);
    expect(planReintento(sesion, url, VIGENCIA_MARCA_MS + 1)).toBe("auto");
  });

  it("sin almacenamiento o si falla, solo el botón", () => {
    expect(planReintento(null, url, 0)).toBe("boton");
    const roto = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
    };
    expect(planReintento(roto, url, 0)).toBe("boton");
    expect(() => marcarReintento(roto, url, 0)).not.toThrow();
  });
});
