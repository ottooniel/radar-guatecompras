import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** Con `estado.lleno`, el navegador no deja escribir. */
function almacenamiento() {
  const datos = new Map<string, string>();
  const estado = { lleno: false };
  vi.stubGlobal("localStorage", {
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => {
      if (estado.lleno) {
        throw new DOMException("cuota", "QuotaExceededError");
      }
      datos.set(clave, valor);
    },
  });
  return estado;
}

/** Como al recargar: la memoria empieza vacía. */
async function cargar() {
  vi.resetModules();
  return import("./guardadas");
}

describe("concursos guardados en el navegador", () => {
  it("si no se puede escribir, lo nuevo dura hasta recargar", async () => {
    const estado = almacenamiento();
    let { alternarGuardada, leerGuardadas } = await cargar();
    expect(alternarGuardada("101")).toEqual({ guardo: true, salio: null });
    estado.lleno = true;
    expect(alternarGuardada("102").guardo).toBe(false);
    expect(leerGuardadas()).toEqual(["102", "101"]);
    // La que solo está en memoria sí se quita; la escrita, no.
    expect(alternarGuardada("102").guardo).toBe(true);
    expect(alternarGuardada("101").guardo).toBe(false);
    expect(leerGuardadas()).toEqual(["101"]);
    ({ alternarGuardada, leerGuardadas } = await cargar());
    expect(leerGuardadas()).toEqual(["101"]);
  });

  it("al pasar de 100 sale la más antigua y dice cuál", async () => {
    almacenamiento();
    const { alternarGuardada, leerGuardadas } = await cargar();
    for (let nog = 1; nog <= 100; nog++) {
      expect(alternarGuardada(String(nog)).salio).toBeNull();
    }
    expect(alternarGuardada("101")).toEqual({ guardo: true, salio: "1" });
    expect((await cargar()).leerGuardadas()).toEqual(leerGuardadas());
    expect(leerGuardadas()).toHaveLength(100);
    expect(leerGuardadas()).not.toContain("1");
    expect(alternarGuardada("101")).toEqual({ guardo: true, salio: null });
  });
});
