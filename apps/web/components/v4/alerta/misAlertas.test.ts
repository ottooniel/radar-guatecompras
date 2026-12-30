import { afterEach, describe, expect, it, vi } from "vitest";
import type { MiAlerta } from "./misAlertas";

// Sin React: suscribirse basta para oír lo que cambia en otra pestaña. Lo que
// devuelve es lo que se vería: el estado si hay ventana, o el del servidor.
vi.mock("react", () => ({
  useMemo: (calcular: () => unknown) => calcular(),
  useSyncExternalStore: (
    suscribir: (oyente: () => void) => () => void,
    leer: () => string,
    enServidor: () => string,
  ) => {
    if (typeof window === "undefined") {
      return enServidor();
    }
    suscribir(() => {});
    return leer();
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

const CLAVE = "radar:alertas";

const alerta = (id: string, mas: Partial<MiAlerta> = {}): MiAlerta => ({
  id,
  ver: `ver-${id}`,
  nombre: `Alerta ${id}`,
  zona: "Todo el país",
  ...mas,
});

/** Con la forma de los de `firmar`: propósito, id, vencimiento y versión. */
const enlace = (proposito: string, version: number) =>
  `${btoa(`${proposito}|1||${version}`)}.firma`;

/** Con `lleno`, el navegador no deja escribir; con `ilegible`, tampoco leer. */
function navegador() {
  const datos = new Map<string, string>();
  const estado = {
    lleno: false,
    ilegible: false,
    /** El aviso que manda el navegador cuando escribe otra pestaña. */
    alCambiar: (() => {}) as (evento: { key: string | null }) => void,
  };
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
  vi.stubGlobal("window", {
    addEventListener: (_: string, oyente: typeof estado.alCambiar) => {
      estado.alCambiar = oyente;
    },
    removeEventListener: () => {},
  });
  return {
    estado,
    /** Otra pestaña: no pasa por este módulo. */
    escribirEnOtra: (...alertas: MiAlerta[]) =>
      datos.set(CLAVE, JSON.stringify(alertas)),
    escritas: () => JSON.parse(datos.get(CLAVE) ?? "[]") as MiAlerta[],
  };
}

const ids = (alertas: MiAlerta[]) => alertas.map((a) => a.id);

/** Una pestaña nueva: su memoria empieza vacía. */
async function abrirPestana() {
  vi.resetModules();
  const { guardarAlerta, useMisAlertas: ver } = await import("./misAlertas");
  return { guardarAlerta, ver };
}

describe("«Tus alertas» en el navegador", () => {
  it("con dos pestañas quedan las tres (#107)", async () => {
    const { escritas } = navegador();
    const a = await abrirPestana();
    a.guardarAlerta(alerta("1"));
    const b = await abrirPestana();
    b.guardarAlerta(alerta("2"));
    a.guardarAlerta(alerta("3"));
    expect(ids(escritas())).toEqual(["3", "2", "1"]);
    expect(ids(a.ver())).toEqual(["3", "2", "1"]);
  });

  it("muestra lo que guarda otra pestaña mientras escucha", async () => {
    const { estado, escribirEnOtra } = navegador();
    const { ver } = await abrirPestana();
    expect(ver()).toEqual([]);
    escribirEnOtra(alerta("1"));
    estado.alCambiar({ key: "otra-clave" });
    expect(ids(ver())).toEqual([]);
    estado.alCambiar({ key: CLAVE });
    expect(ids(ver())).toEqual(["1"]);
  });

  it("al volver a escuchar lee lo que cambió mientras tanto", async () => {
    const { escribirEnOtra } = navegador();
    const { guardarAlerta, ver } = await abrirPestana();
    guardarAlerta(alerta("1"));
    escribirEnOtra(alerta("2"), alerta("1"));
    expect(ids(ver())).toEqual(["2", "1"]);
  });

  it("si la primera lectura falla, guardar no borra lo que ya había", async () => {
    const { estado, escribirEnOtra, escritas } = navegador();
    escribirEnOtra(alerta("1", { editar: "editar-1" }));
    estado.ilegible = true;
    const { guardarAlerta, ver } = await abrirPestana();
    guardarAlerta(alerta("2"));
    guardarAlerta(alerta("1", { nombre: "Otro nombre" }));
    expect(ids(ver())).toEqual(["1", "2"]);
    expect(ids(escritas())).toEqual(["1"]);
    // Al volver a leer entra lo que estaba solo en memoria.
    estado.ilegible = false;
    guardarAlerta(alerta("3"));
    expect(ids(escritas())).toEqual(["3", "1", "2"]);
    expect(escritas()[1]).toEqual(
      alerta("1", { nombre: "Otro nombre", editar: "editar-1" }),
    );
  });

  it("si una lectura falla después, conserva lo que se veía y no escribe", async () => {
    const { estado, escribirEnOtra, escritas } = navegador();
    const { guardarAlerta, ver } = await abrirPestana();
    guardarAlerta(alerta("1"));
    escribirEnOtra(alerta("2"), alerta("1"));
    estado.ilegible = true;
    guardarAlerta(alerta("3"));
    expect(ids(ver())).toEqual(["3", "1"]);
    expect(ids(escritas())).toEqual(["2", "1"]);
  });

  it("si no se puede escribir, lo nuevo queda en memoria y entra después", async () => {
    const { estado, escribirEnOtra, escritas } = navegador();
    const { guardarAlerta, ver } = await abrirPestana();
    guardarAlerta(alerta("1"));
    estado.lleno = true;
    guardarAlerta(alerta("2"));
    expect(ids(ver())).toEqual(["2", "1"]);
    escribirEnOtra(alerta("3"), alerta("1"));
    estado.alCambiar({ key: CLAVE });
    expect(ids(ver())).toEqual(["2", "3", "1"]);
    estado.lleno = false;
    guardarAlerta(alerta("4"));
    expect(ids(escritas())).toEqual(["4", "2", "3", "1"]);
  });

  it("actualizar no repite la alerta ni pierde el `editar` de otra pestaña", async () => {
    const { escribirEnOtra, escritas } = navegador();
    const { guardarAlerta } = await abrirPestana();
    guardarAlerta(alerta("1", { editar: "viejo" }));
    escribirEnOtra(alerta("2"), alerta("1", { editar: "nuevo" }));
    // Sin cambios, conserva su lugar.
    guardarAlerta(alerta("1"));
    expect(ids(escritas())).toEqual(["2", "1"]);
    guardarAlerta(alerta("1", { nombre: "Otro nombre" }));
    expect(escritas()).toEqual([
      alerta("1", { nombre: "Otro nombre", editar: "nuevo" }),
      alerta("2"),
    ]);
  });

  it("un guardado pendiente no pisa los enlaces que otra pestaña cambió después", async () => {
    const { estado, escribirEnOtra, escritas } = navegador();
    const { guardarAlerta, ver } = await abrirPestana();
    const vieja = alerta("1", { ver: enlace("ver", 0), editar: "viejo" });
    const nueva = { ...vieja, ver: enlace("ver", 1), editar: "nuevo" };
    guardarAlerta(vieja);
    estado.lleno = true;
    guardarAlerta({ ...vieja, nombre: "Otro nombre" });
    escribirEnOtra(nueva);
    estado.alCambiar({ key: CLAVE });
    expect(ver()).toEqual([nueva]);
    estado.lleno = false;
    guardarAlerta(alerta("2"));
    expect(escritas()).toEqual([alerta("2"), nueva]);
    // Al revés sí: los enlaces cambiados aquí reemplazan a los de antes.
    estado.ilegible = true;
    const cambiada = { ...nueva, ver: enlace("ver", 2), editar: "último" };
    guardarAlerta(cambiada);
    estado.ilegible = false;
    guardarAlerta(alerta("3"));
    expect(escritas()).toEqual([alerta("3"), cambiada, alerta("2")]);
  });

  it("lo que ya estaba escrito no queda pendiente", async () => {
    const { estado, escribirEnOtra, escritas } = navegador();
    const { guardarAlerta } = await abrirPestana();
    guardarAlerta(alerta("1"));
    estado.lleno = true;
    guardarAlerta(alerta("1"));
    estado.lleno = false;
    escribirEnOtra(alerta("1", { nombre: "Otro nombre" }));
    guardarAlerta(alerta("2"));
    expect(escritas()[1]).toEqual(alerta("1", { nombre: "Otro nombre" }));
  });

  it("guarda hasta 20: sale la más antigua y no vuelve", async () => {
    const { escritas } = navegador();
    const a = await abrirPestana();
    a.guardarAlerta(alerta("1"));
    const b = await abrirPestana();
    for (let n = 2; n <= 21; n++) {
      b.guardarAlerta(alerta(String(n)));
    }
    a.guardarAlerta(alerta("22"));
    expect(escritas()).toHaveLength(20);
    expect(ids(escritas()).slice(0, 2)).toEqual(["22", "21"]);
    expect(ids(escritas()).at(-1)).toBe("3");
  });

  it("en el servidor y al hidratar la lista va vacía", async () => {
    const { escribirEnOtra } = navegador();
    escribirEnOtra(alerta("1"));
    vi.stubGlobal("window", undefined);
    const { ver } = await abrirPestana();
    expect(ver()).toEqual([]);
  });
});
