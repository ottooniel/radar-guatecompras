import { afterEach, describe, expect, it, vi } from "vitest";
import type { BusquedaAnalisis } from "./busquedas-analisis";

const BUSQUEDA: BusquedaAnalisis = {
  consulta: "unidad=52-154",
  titulo: "Unidad 52-154",
  guardada: "2026-11-24T12:00:00.000Z",
  corte: "24 de noviembre",
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

function almacenamiento(alEscribir?: (clave: string, valor: string) => void) {
  const datos = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    get length() {
      return datos.size;
    },
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => {
      alEscribir?.(clave, valor);
      datos.set(clave, valor);
    },
    removeItem: (clave: string) => {
      datos.delete(clave);
    },
  });
  return datos;
}

async function cargar() {
  vi.resetModules();
  return import("./busquedas-analisis");
}

describe("búsquedas guardadas en el navegador", () => {
  it("prueba el almacenamiento una sola vez", async () => {
    let escrituras = 0;
    almacenamiento(() => {
      escrituras += 1;
    });
    const { estadoAlmacen } = await cargar();
    expect(estadoAlmacen()).toBe("ok");
    expect(estadoAlmacen()).toBe("ok");
    // setItem de la prueba; removeItem no cuenta. La segunda llamada no escribe.
    expect(escrituras).toBe(1);
  });

  it("si el navegador no deja escribir, está bloqueado", async () => {
    almacenamiento(() => {
      throw new DOMException("bloqueado", "SecurityError");
    });
    const { alternarBusqueda, estadoAlmacen } = await cargar();
    expect(estadoAlmacen()).toBe("bloqueado");
    expect(alternarBusqueda(BUSQUEDA).guardo).toBe(false);
    expect(estadoAlmacen()).toBe("bloqueado");
  });

  it("con la cuota llena, la prueba cabe y el guardado real no", async () => {
    almacenamiento((clave) => {
      if (clave === "radar:analisis:busquedas") {
        throw new DOMException("cuota", "QuotaExceededError");
      }
    });
    const { alternarBusqueda, leerBusquedas, estadoAlmacen } = await cargar();
    expect(estadoAlmacen()).toBe("ok");
    expect(alternarBusqueda(BUSQUEDA).guardo).toBe(false);
    expect(leerBusquedas()).toEqual([]);
    expect(estadoAlmacen()).toBe("lleno");
  });

  it.each([
    ["con una ya escrita, falta espacio", [BUSQUEDA], "ok", "lleno"],
    ["sin nada escrito, está bloqueado", [], "bloqueado", "bloqueado"],
  ])("si no cabe ni la prueba, %s", async (_, escritas, antes, alFallar) => {
    let agotada = true;
    const datos = almacenamiento(() => {
      if (agotada) {
        throw new DOMException("cuota", "QuotaExceededError");
      }
    });
    if (escritas.length > 0) {
      datos.set("radar:analisis:busquedas", JSON.stringify(escritas));
    }
    const { alternarBusqueda, estadoAlmacen } = await cargar();
    const otra = { ...BUSQUEDA, consulta: "unidad=52-155" };
    expect(estadoAlmacen()).toBe(antes);
    expect(alternarBusqueda(otra).guardo).toBe(false);
    expect(estadoAlmacen()).toBe(alFallar);
    // Con espacio otra vez, sin recargar.
    agotada = false;
    expect(alternarBusqueda(otra).guardo).toBe(true);
    expect(estadoAlmacen()).toBe("ok");
    // Ya se pudo escribir: si vuelve a fallar, falta espacio.
    agotada = true;
    expect(
      alternarBusqueda({ ...BUSQUEDA, consulta: "unidad=52-156" }).guardo,
    ).toBe(false);
    expect(estadoAlmacen()).toBe("lleno");
  });

  it("la nota explica el último intento, sin importar qué pasó antes", async () => {
    let falla: string | null = null;
    almacenamiento(() => {
      if (falla !== null) {
        throw new DOMException("no se pudo", falla);
      }
    });
    const { alternarBusqueda, estadoAlmacen } = await cargar();
    const pasos = [
      ["SecurityError", "bloqueado"],
      [null, "ok"],
      ["SecurityError", "bloqueado"],
      ["QuotaExceededError", "lleno"],
      [null, "ok"],
      ["QuotaExceededError", "lleno"],
      ["SecurityError", "bloqueado"],
    ] as const;
    const notas = pasos.map(([error], i) => {
      falla = error;
      alternarBusqueda({ ...BUSQUEDA, consulta: `unidad=${i}` });
      return estadoAlmacen();
    });
    expect(notas).toEqual(pasos.map(([, nota]) => nota));
  });

  it("si quitar falla, la búsqueda sigue y la nota no cambia", async () => {
    let bloquear = false;
    almacenamiento((clave) => {
      if (bloquear && clave === "radar:analisis:busquedas") {
        throw new DOMException("cuota", "QuotaExceededError");
      }
    });
    const { alternarBusqueda, leerBusquedas, estadoAlmacen } = await cargar();
    expect(alternarBusqueda(BUSQUEDA).guardo).toBe(true);
    expect(estadoAlmacen()).toBe("ok");
    bloquear = true;
    expect(alternarBusqueda(BUSQUEDA).guardo).toBe(false);
    expect(leerBusquedas()).toEqual([BUSQUEDA]);
    expect(estadoAlmacen()).toBe("ok");
  });

  it("al pasar de 30 dice cuál salió, y si no cupo la nota dice «lleno»", async () => {
    let bloquear = false;
    almacenamiento((clave) => {
      if (bloquear && clave === "radar:analisis:busquedas") {
        throw new DOMException("cuota", "QuotaExceededError");
      }
    });
    const { alternarBusqueda, leerBusquedas, estadoAlmacen } = await cargar();
    const numero = (n: number) => ({
      ...BUSQUEDA,
      consulta: `unidad=${n}`,
      titulo: `Unidad ${n}`,
    });
    for (let n = 1; n <= 30; n++) {
      expect(alternarBusqueda(numero(n))).toEqual({
        guardo: true,
        salio: null,
      });
    }
    bloquear = true;
    expect(alternarBusqueda(numero(31))).toEqual({
      guardo: false,
      salio: null,
    });
    expect(estadoAlmacen()).toBe("lleno");
    expect(leerBusquedas()).toHaveLength(30);
    bloquear = false;
    expect(alternarBusqueda(numero(31))).toEqual({
      guardo: true,
      salio: "Unidad 1",
    });
    expect(estadoAlmacen()).toBe("ok");
    expect(leerBusquedas()).toHaveLength(30);
  });
});
