import { crearAlerta, editarAlerta } from "@radar-guatecompras/core/alertas";
import {
  esquemaBorrador,
  esquemaCambios,
} from "@radar-guatecompras/core/alerta-borrador";
import { MODALIDADES_ABIERTAS } from "@radar-guatecompras/core/modalidades";
import { firmar } from "@radar-guatecompras/core/tokens";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { confirmar } from "@/app/(v4)/alertas/confirmar/acciones";
import {
  crear,
  editar,
  enviarSinJavaScript,
} from "@/app/(v4)/oportunidades/alerta/acciones";
import { MAX_TEXTO_LISTA } from "@/components/v4/alerta/valores";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { cerrarPool, obtenerPool } from "./db";
import {
  consultaAmpliada,
  opcionesDeAlerta,
  palabrasBuscables,
} from "./formulario-alerta";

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

  it("las unidades elegidas van con su nombre; sin nombre, con su código tal cual", async () => {
    expect((await opcionesDeAlerta(["52-2", "no-existe"])).unidades).toEqual([
      { valor: "52-2", nombre: "Hospital General de Accidentes Ceibal" },
      { valor: "no-existe", nombre: "no-existe" },
    ]);
  });

  it("solo ofrece ampliar si una frase tiene términos buscables distintos", async () => {
    for (const frases of [
      ["cloro"],
      ["de oficina"],
      ["cloro", "escobas"],
      ["mi impresora"],
      ["mi impresora", "cloro"],
      ["impresora impresoras"],
      ["cloro industrial", "cloro", "industriales"],
      ["5", "5 5,000"],
    ]) {
      expect(await consultaAmpliada(frases)).toBeNull();
    }
    expect(await consultaAmpliada(["útiles de oficina"])).toBe(
      "útiles, oficina",
    );
    expect(await consultaAmpliada(["papel bond - carta", "papel"])).toBe(
      "papel, bond, carta",
    );
    expect(await consultaAmpliada(["mi impresora láser", "impresoras"])).toBe(
      "impresora, láser",
    );
    const larga = Array.from({ length: 35 }, (_, i) => `pza${i}`).join(" ");
    expect(larga.length).toBeLessThanOrEqual(200);
    expect(await consultaAmpliada([larga])).toBeNull();
  });

  it("descarta alternativas vacías sin quitar palabras dentro de una frase", async () => {
    expect(await palabrasBuscables(["de"])).toEqual([]);
    expect(
      await palabrasBuscables(["de la", "perfil U de acero", "para", "cloro"]),
    ).toEqual(["perfil U de acero", "cloro"]);
  });

  it("impide crear o editar alertas sin términos buscables", async () => {
    const creada = await crearAlerta(
      obtenerPool(),
      esquemaBorrador.parse(formulario),
      new Date(),
    );
    const token = firmar(SECRETO, "editar", creada.id, new Date(), 1);
    const vacio = { ...formulario, palabras: ["de", "la"] };
    for (const r of [await crear(vacio, ""), await editar(token, vacio)]) {
      expect(r).toMatchObject({
        estado: "errores",
        errores: { palabras: expect.any(String) },
      });
    }
  });

  it("sin JavaScript, el servidor lee las palabras hasta el tope del campo", async () => {
    const datos = new FormData();
    datos.set("vendo", "x".repeat(MAX_TEXTO_LISTA + 1));
    const { resultado, valores } = await enviarSinJavaScript(null, datos);
    expect(valores.texto).toHaveLength(MAX_TEXTO_LISTA);
    expect(resultado.estado).toBe("errores");
  });

  it("llamar a la acción con un enlace en las palabras da error", async () => {
    for (const malo of ["https://x.co", "Ingresa: banco.com", "a@b.gt"]) {
      for (const campo of ["palabras", "excluir"] as const) {
        const r = await crear({ ...formulario, [campo]: [malo] }, "");
        expect(r).toMatchObject({
          estado: "errores",
          errores: { [campo]: expect.stringContaining("usa solo letras") },
        });
      }
    }
    const largas = await crear(
      { ...formulario, palabras: ["x".repeat(201)] },
      "",
    );
    expect(largas.estado).toBe("errores");
    const muchas = await crear(
      {
        ...formulario,
        palabras: Array.from({ length: 21 }, (_, i) => `p${i}`),
      },
      "",
    );
    expect(muchas.estado).toBe("errores");
  });

  it("a mano, semanal con compra directa o con la lista vacía no pasa ni al crear ni al editar", async () => {
    const creada = await crearAlerta(
      obtenerPool(),
      esquemaBorrador.parse(formulario),
      new Date(),
    );
    const token = firmar(SECRETO, "editar", creada.id, new Date(), 1);
    for (const modalidades of [[...MODALIDADES_ABIERTAS], []]) {
      const malo = {
        ...formulario,
        modalidades,
        frecuencia: "semanal" as const,
      };
      for (const r of [
        await crear(malo, ""),
        await editar(token, { ...malo, correos: [] }),
      ]) {
        expect(r).toMatchObject({
          estado: "errores",
          errores: {
            frecuencia: expect.stringContaining("suelen cerrar en 2 o 3 días"),
          },
        });
      }
    }
    // Guardada como «todas» (lista vacía): se guarda sin cambios y sigue vacía.
    const guardada = async () =>
      (
        await obtenerPool().query(
          "SELECT modalidades, frecuencia FROM alertas WHERE id = $1",
          [creada.id],
        )
      ).rows[0];
    expect(await guardada()).toEqual({ modalidades: [], frecuencia: "diaria" });
    await editarAlerta(
      obtenerPool(),
      creada.id,
      esquemaCambios.parse({ ...formulario, correos: [] }),
      new Date(),
    );
    expect(await guardada()).toEqual({ modalidades: [], frecuencia: "diaria" });
    await obtenerPool().query("DELETE FROM alertas WHERE id = $1", [creada.id]);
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
