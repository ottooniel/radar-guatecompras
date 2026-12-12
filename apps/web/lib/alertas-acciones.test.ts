import { crearAlerta } from "@radar-guatecompras/core/alertas";
import { esquemaBorrador } from "@radar-guatecompras/core/alerta-borrador";
import { MODALIDADES_ABIERTAS } from "@radar-guatecompras/core/modalidades";
import { firmar } from "@radar-guatecompras/core/tokens";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { confirmar } from "@/app/(v4)/alertas/confirmar/acciones";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { cerrarPool, obtenerPool } from "./db";

const databaseUrl = process.env.DATABASE_URL;
const SECRETO = "secreto-de-prueba-de-mas-de-32-caracteres";

const formulario = {
  palabras: ["escritorios"],
  excluir: [],
  todoElPais: true,
  departamentos: [],
  rubros: [],
  unidades: [],
  modalidades: [...MODALIDADES_ABIERTAS],
  frecuencia: "diaria" as const,
  correos: ["creador@example.com", "invitado@example.com"],
  quitar: [],
};

describe.skipIf(databaseUrl === undefined)("acciones de alertas", () => {
  beforeAll(async () => {
    const url = await crearBaseConFixture(
      databaseUrl!,
      "radar_acciones_alertas_test",
    );
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("ALERTAS_ABIERTAS", "1");
    vi.stubEnv("ALERTAS_SECRETO", SECRETO);
    vi.stubEnv("CORREO_PROVEEDOR", "archivo");
  }, 120_000);

  afterAll(async () => {
    await cerrarPool();
    vi.unstubAllEnvs();
  });

  it("solo el creador recibe el enlace de editar, y solo una vez", async () => {
    const creada = await crearAlerta(
      obtenerPool(),
      esquemaBorrador.parse(formulario),
      new Date(),
    );
    const pedir = (correo: string) => {
      const { id } = creada.destinatarios.find((d) => d.email === correo)!;
      const datos = new FormData();
      datos.set("t", firmar(SECRETO, "confirmar", id, new Date()));
      return confirmar(null, datos);
    };

    const creador = await pedir("creador@example.com");
    expect(creador).toMatchObject({ ok: true, editar: expect.any(String) });

    const invitado = await pedir("invitado@example.com");
    expect(invitado).toMatchObject({ ok: true, ver: expect.any(String) });
    expect(invitado).not.toHaveProperty("editar");

    expect(await pedir("creador@example.com")).toEqual({
      ok: false,
      mensaje: "Este correo ya estaba confirmado.",
    });
  });
});
