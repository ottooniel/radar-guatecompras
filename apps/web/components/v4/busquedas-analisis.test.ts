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
    const { sePuedeGuardar } = await cargar();
    expect(sePuedeGuardar()).toBe(true);
    expect(sePuedeGuardar()).toBe(true);
    // setItem de la prueba; removeItem no cuenta. La segunda llamada no escribe.
    expect(escrituras).toBe(1);
  });

  it("con la cuota llena, la prueba cabe y el guardado real no", async () => {
    almacenamiento((clave) => {
      if (clave === "radar:analisis:busquedas") {
        throw new DOMException("cuota", "QuotaExceededError");
      }
    });
    const { alternarBusqueda, leerBusquedas, sePuedeGuardar } = await cargar();
    expect(sePuedeGuardar()).toBe(true);
    expect(alternarBusqueda(BUSQUEDA)).toBe(false);
    expect(leerBusquedas()).toEqual([]);
    expect(sePuedeGuardar()).toBe(false);
  });

  it("si quitar falla, la búsqueda sigue y la nota usa ese intento", async () => {
    let bloquear = false;
    almacenamiento((clave) => {
      if (bloquear && clave === "radar:analisis:busquedas") {
        throw new DOMException("bloqueado", "QuotaExceededError");
      }
    });
    const { alternarBusqueda, leerBusquedas, sePuedeGuardar } = await cargar();
    expect(alternarBusqueda(BUSQUEDA)).toBe(true);
    expect(leerBusquedas()).toEqual([BUSQUEDA]);
    bloquear = true;
    expect(alternarBusqueda(BUSQUEDA)).toBe(false);
    expect(leerBusquedas()).toEqual([BUSQUEDA]);
    expect(sePuedeGuardar()).toBe(false);
  });
});
