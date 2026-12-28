import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/db", () => ({ obtenerPool: () => ({ query }) }));

/** Las consultas quedan en espera hasta que la prueba las suelta. */
let pendientes: PromiseWithResolvers<unknown>[] = [];
const FILA = {
  total: 0,
  nuevas: 0,
  dia_anterior: 0,
  vacia: false,
  meses: 1,
  ejemplos: [],
};
const soltar = () => {
  const [filas, ...resto] = pendientes.splice(0);
  filas!.resolve({ rows: resto.length > 0 ? [] : [FILA] });
  resto.forEach((p) => p.resolve({ rows: [FILA] }));
};
const unMomento = () => new Promise((listo) => setTimeout(listo, 20));

const pedir = (corte: AbortController, palabras = ["cloro"]) =>
  POST(
    new Request("http://localhost/oportunidades/alerta/vista", {
      method: "POST",
      body: JSON.stringify({
        palabras,
        excluir: [],
        todoElPais: true,
        departamentos: [],
        rubros: [],
        unidades: [],
        modalidades: ["Cotización%"],
      }),
      signal: corte.signal,
    }),
  );

const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);

beforeEach(() => {
  vi.stubEnv("ALERTAS_ABIERTAS", "1");
  pendientes = [];
  consola.mockClear();
  query.mockReset().mockImplementation(() => {
    const espera = Promise.withResolvers<unknown>();
    pendientes.push(espera);
    return espera.promise;
  });
});
afterEach(() => vi.unstubAllEnvs());

it("la de 30 días no empieza antes de que terminen las abiertas", async () => {
  const respuesta = pedir(new AbortController());
  await unMomento();
  // buscarAbiertas: la página y sus conteos.
  expect(query).toHaveBeenCalledTimes(2);
  soltar();
  await unMomento();
  expect(query).toHaveBeenCalledTimes(3);
  soltar();
  const lista = await respuesta;
  expect(lista.status).toBe(200);
  expect(await lista.json()).toMatchObject({ total: 0, abiertos: 0 });
});

it("distingue palabras comunes de cero coincidencias sin consultar los 30 días", async () => {
  query
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValue({ rows: [{ ...FILA, vacia: true }] });
  const respuesta = await pedir(new AbortController(), ["de la"]);
  expect(respuesta.status).toBe(200);
  expect(await respuesta.json()).toEqual({ consultaVacia: true });
  expect(query).toHaveBeenCalledTimes(2);
});

it("cancelada antes de empezar: no consulta ni registra un fallo", async () => {
  const corte = new AbortController();
  const respuesta = pedir(corte);
  corte.abort();
  expect((await respuesta).status).toBe(499);
  expect(query).not.toHaveBeenCalled();
  expect(consola).not.toHaveBeenCalled();
});

it("cancelada entre las dos: no lanza la segunda", async () => {
  const corte = new AbortController();
  const respuesta = pedir(corte);
  await unMomento();
  corte.abort();
  soltar();
  expect((await respuesta).status).toBe(499);
  expect(query).toHaveBeenCalledTimes(2);
  expect(consola).not.toHaveBeenCalled();
});

it("solo se registra el fallo de una que sigue en pie", async () => {
  for (const [cancelar, estado, registros] of [
    [true, 499, 0],
    [false, 500, 1],
  ] as const) {
    const corte = new AbortController();
    const respuesta = pedir(corte);
    await unMomento();
    if (cancelar) {
      corte.abort();
    }
    pendientes.splice(0).forEach((p) => p.reject(new Error("caída")));
    expect((await respuesta).status).toBe(estado);
    expect(consola).toHaveBeenCalledTimes(registros);
  }
});
