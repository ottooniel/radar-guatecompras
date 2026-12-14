import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmar } from "@/app/(v4)/alertas/confirmar/acciones";
import PaginaConfirmar from "@/app/(v4)/alertas/confirmar/page";
import { responder } from "@/app/(v4)/oportunidades/(bandeja)/acciones";
import {
  crear,
  editar,
  reenviar,
} from "@/app/(v4)/oportunidades/alerta/acciones";
import PaginaEditar from "@/app/(v4)/oportunidades/alerta/editar/page";
import PaginaCrear from "@/app/(v4)/oportunidades/alerta/page";
import { POST as vista } from "@/app/(v4)/oportunidades/alerta/vista/route";
import { alertasAbiertas } from "./env";

const APAGADAS = {
  estado: "aviso",
  mensaje: "Las alertas todavía no están disponibles",
};
const searchParams = Promise.resolve({});

describe("alertas apagadas", () => {
  beforeEach(() => {
    vi.stubEnv("ALERTAS_ABIERTAS", undefined);
    // Sin base: tocarla haría fallar la prueba con otro mensaje.
    vi.stubEnv("DATABASE_URL", undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("solo ALERTAS_ABIERTAS=1 las enciende", () => {
    expect(alertasAbiertas({})).toBe(false);
    expect(alertasAbiertas({ ALERTAS_ABIERTAS: "0" })).toBe(false);
    expect(alertasAbiertas({ ALERTAS_ABIERTAS: "1" })).toBe(true);
  });

  it("las páginas responden 404", async () => {
    for (const pagina of [PaginaCrear, PaginaEditar, PaginaConfirmar]) {
      await expect(pagina({ searchParams })).rejects.toThrow(/404/);
    }
    const respuesta = await vista(
      new Request("http://localhost/x", { method: "POST" }),
    );
    expect(respuesta.status).toBe(404);
  });

  it("las acciones avisan sin tocar la base", async () => {
    const formulario = {} as Parameters<typeof crear>[0];
    expect(await crear(formulario, "")).toEqual(APAGADAS);
    expect(await editar("x", formulario)).toEqual(APAGADAS);
    expect(await reenviar("x")).toEqual(APAGADAS);
    expect(await confirmar(null, new FormData())).toEqual({
      ok: false,
      mensaje: APAGADAS.mensaje,
    });
    expect(await responder(new FormData())).toEqual({
      error: `${APAGADAS.mensaje}. No guardamos tu respuesta.`,
    });
  });
});
