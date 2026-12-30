import { afterEach, describe, expect, it, vi } from "vitest";

// Sin React: suscribirse basta para oír lo que cambia en otra pestaña.
vi.mock("react", () => ({
  useSyncExternalStore: (suscribir: (oyente: () => void) => void) =>
    suscribir(() => {}),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** Con `lleno`, el navegador no deja escribir; con `ilegible`, tampoco leer. */
function almacenamiento() {
  const datos = new Map<string, string>();
  const estado = { lleno: false, ilegible: false };
  vi.stubGlobal("localStorage", {
    getItem: (clave: string) => {
      if (estado.ilegible) {
        throw new DOMException("bloqueado", "SecurityError");
      }
      return datos.get(clave) ?? null;
    },
    setItem: (clave: string, valor: string) => {
      if (estado.lleno) {
        throw new DOMException("cuota", "QuotaExceededError");
      }
      datos.set(clave, valor);
    },
  });
  return estado;
}

/** Otra pestaña: no pasa por este módulo ni avisa mientras nadie escucha. */
function escribirEnOtra(nogs: string[]) {
  localStorage.setItem("radar:guardadas", JSON.stringify(nogs));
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

  it("si tampoco se puede leer, una que estaba escrita no se quita", async () => {
    const estado = almacenamiento();
    const { alternarGuardada, leerGuardadas } = await cargar();
    alternarGuardada("101");
    estado.lleno = estado.ilegible = true;
    expect(alternarGuardada("101").guardo).toBe(false);
    expect(leerGuardadas()).toEqual(["101"]);
  });

  it("con 100 y sin poder escribir, no entra otra ni sale ninguna", async () => {
    const estado = almacenamiento();
    const { alternarGuardada, leerGuardadas } = await cargar();
    for (let nog = 1; nog <= 100; nog++) {
      alternarGuardada(String(nog));
    }
    const antes = leerGuardadas();
    estado.lleno = true;
    expect(alternarGuardada("101")).toEqual({ guardo: false, salio: "1" });
    expect(leerGuardadas()).toEqual(antes);
  });

  it("si otra pestaña cambia la lista, entra todo lo escrito y, si cabe, lo de memoria", async () => {
    const estado = almacenamiento();
    let alCambiar: (evento: { key: string }) => void = () => {};
    vi.stubGlobal("window", {
      addEventListener: (_: string, oyente: typeof alCambiar) => {
        alCambiar = oyente;
      },
    });
    const enOtra = (nogs: string[]) => {
      estado.lleno = false;
      localStorage.setItem("radar:guardadas", JSON.stringify(nogs));
      estado.lleno = true;
      alCambiar({ key: "radar:guardadas" });
    };
    const {
      alternarGuardada,
      leerGuardadas,
      useGuardadas: escuchar,
    } = await cargar();
    escuchar();
    const viejas = Array.from({ length: 97 }, (_, i) => String(i + 1));
    enOtra(viejas);
    for (const nog of ["201", "202", "203"]) {
      expect(alternarGuardada(nog)).toEqual({ guardo: false, salio: null });
    }
    // La 203 ya quedó escrita. De las otras cabe una: la más reciente.
    enOtra(["301", "203", ...viejas]);
    expect(leerGuardadas()).toEqual(["202", "301", "203", ...viejas]);
    enOtra(["302", "301", "203", ...viejas]);
    expect(leerGuardadas()).toEqual(["302", "301", "203", ...viejas]);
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

  it("lo que otra pestaña guardó sin que esta oyera no se pierde (#100)", async () => {
    almacenamiento();
    const { alternarGuardada, leerGuardadas } = await cargar();
    alternarGuardada("101");
    escribirEnOtra(["102", "101"]);
    expect(alternarGuardada("103").guardo).toBe(true);
    expect((await cargar()).leerGuardadas()).toEqual(["103", "102", "101"]);
    expect(leerGuardadas()).toEqual(["103", "102", "101"]);
  });

  it("al volver a escuchar lee lo que cambió mientras tanto (#100)", async () => {
    almacenamiento();
    vi.stubGlobal("window", { addEventListener: () => {} });
    const {
      alternarGuardada,
      leerGuardadas,
      useGuardadas: escuchar,
    } = await cargar();
    alternarGuardada("101");
    escribirEnOtra(["102", "101"]);
    escuchar();
    expect(leerGuardadas()).toEqual(["102", "101"]);
  });

  it("el clic hace lo que decía el botón, aunque otra pestaña ya lo hubiera hecho", async () => {
    const estado = almacenamiento();
    const { alternarGuardada, leerGuardadas } = await cargar();
    alternarGuardada("101");
    escribirEnOtra(["102", "101"]);
    expect(alternarGuardada("102").guardo).toBe(true);
    expect(leerGuardadas()).toEqual(["102", "101"]);
    // Tampoco falla si no se puede escribir: ya estaba hecho.
    escribirEnOtra(["101"]);
    estado.lleno = true;
    expect(alternarGuardada("102").guardo).toBe(true);
    expect(leerGuardadas()).toEqual(["101"]);
  });

  it("si la lectura falla cuando otra pestaña guarda, no se pierde nada (#105)", async () => {
    const estado = almacenamiento();
    let alCambiar: (evento: { key: string }) => void = () => {};
    vi.stubGlobal("window", {
      addEventListener: (_: string, oyente: typeof alCambiar) => {
        alCambiar = oyente;
      },
    });
    const {
      alternarGuardada,
      leerGuardadas,
      useGuardadas: escuchar,
    } = await cargar();
    escuchar();
    alternarGuardada("101");
    estado.ilegible = true;
    escribirEnOtra(["102", "101"]);
    alCambiar({ key: "radar:guardadas" });
    expect(leerGuardadas()).toEqual(["101"]);
    // Sin poder leer no se escribe encima: queda en memoria.
    expect(alternarGuardada("103")).toEqual({ guardo: false, salio: null });
    estado.ilegible = false;
    expect(alternarGuardada("104").guardo).toBe(true);
    expect((await cargar()).leerGuardadas()).toEqual([
      "104",
      "103",
      "102",
      "101",
    ]);
  });

  it("si la primera lectura falla, guardar no borra lo que ya había (#105)", async () => {
    const estado = almacenamiento();
    escribirEnOtra(["102", "101"]);
    estado.ilegible = true;
    const { alternarGuardada, leerGuardadas } = await cargar();
    expect(leerGuardadas()).toEqual([]);
    expect(alternarGuardada("103").guardo).toBe(false);
    estado.ilegible = false;
    alternarGuardada("104");
    expect(leerGuardadas()).toEqual(["104", "103", "102", "101"]);
  });

  it("si la primera lectura falló, el clic en «Guardar» no quita una ya escrita", async () => {
    const estado = almacenamiento();
    escribirEnOtra(["102", "101"]);
    estado.ilegible = true;
    const { alternarGuardada, leerGuardadas } = await cargar();
    expect(leerGuardadas()).toEqual([]);
    estado.ilegible = false;
    expect(alternarGuardada("101").guardo).toBe(true);
    expect((await cargar()).leerGuardadas()).toEqual(["101", "102"]);
  });
});
