import type { AnchorHTMLAttributes, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";

/**
 * Fuera de Next no hay caché incremental: este doble guarda el resultado por
 * clave como unstable_cache (no guarda errores) y anota sus opciones.
 */
const cache = vi.hoisted(() => ({
  opciones: [] as unknown[],
  guardado: new Map<string, Promise<unknown>>(),
}));

vi.mock("next/cache", () => ({
  unstable_cache:
    (
      fn: (...args: unknown[]) => Promise<unknown>,
      partes: string[],
      opciones: unknown,
    ) =>
    (...args: unknown[]) => {
      cache.opciones.push(opciones);
      const clave = JSON.stringify([partes, args]);
      const previo = cache.guardado.get(clave);
      if (previo !== undefined) {
        return previo;
      }
      const nuevo = fn(...args).catch((error: unknown) => {
        cache.guardado.delete(clave);
        throw error;
      });
      cache.guardado.set(clave, nuevo);
      return nuevo;
    },
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import PaginaInicio from "@/app/(v4)/page";
import { cerrarPool, obtenerPool } from "./db";

const databaseUrl = process.env.DATABASE_URL;

async function pintar(): Promise<string> {
  return renderToStaticMarkup(await PaginaInicio());
}

describe.skipIf(databaseUrl === undefined)("Inicio en caché", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = await crearBaseConFixture(
      databaseUrl!,
      "radar_inicio_test",
    );
    process.env.RADAR_AHORA = "2026-11-24T12:00:00-06:00";
  }, 120_000);

  afterAll(async () => {
    vi.restoreAllMocks();
    await cerrarPool();
    process.env.DATABASE_URL = databaseUrl;
    delete process.env.RADAR_AHORA;
  });

  it("si la base falla, Inicio se ve con el texto sin número", async () => {
    vi.spyOn(obtenerPool(), "query").mockRejectedValue(new Error("caída"));
    const html = await pintar();
    expect(html).toContain("¿Qué le vendes al Estado?");
    expect(html).toContain("No pudimos leer los concursos en este momento.");
    expect(html).toContain("Ver todos los concursos abiertos");
    expect(html).not.toMatch(/Ver los \d/);
    vi.restoreAllMocks();
  });

  it("dos renders seguidos consultan la base una sola vez", async () => {
    const consultas = vi.spyOn(obtenerPool(), "query");
    const primero = await pintar();
    const hechas = consultas.mock.calls.length;
    expect(hechas).toBeGreaterThan(0);
    // v6.2: la búsqueda y la lista de ayer, sin héroe.
    expect(primero).toMatch(/Ver los \d+ concursos abiertos/);
    expect(primero).toContain(
      "Compras directas y cotizaciones desde ayer, 23 de noviembre",
    );
    const modalidades = [
      ...primero.matchAll(/<span class="mod">([^<]+)</g),
    ].map((m) => m[1]);
    expect(modalidades.length).toBeGreaterThan(0);
    for (const modalidad of modalidades) {
      expect(["Compra directa", "Cotización"]).toContain(modalidad);
    }
    expect(primero.match(/<li/g)?.length ?? 0).toBeGreaterThan(0);
    // «Qué buscas»: Enter del teclado virtual dice «buscar» y el campo no
    // cambia de tipo (type="search" cambia su aspecto en Safari y Chrome).
    const inicioQ = primero.lastIndexOf("<", primero.indexOf('id="q"'));
    const q = primero.slice(inicioQ, primero.indexOf(">", inicioQ) + 1);
    expect(q.startsWith("<input")).toBe(true);
    expect(q).toContain('enterKeyHint="search"');
    expect(q).not.toContain("type=");
    expect(await pintar()).toBe(primero);
    expect(consultas.mock.calls.length).toBe(hechas);
    expect(cache.opciones.at(-1)).toEqual({
      revalidate: 600,
      tags: ["inicio"],
    });
  });

  it("ofrece el aviso por correo solo con las alertas encendidas", async () => {
    vi.stubEnv("ALERTAS_ABIERTAS", undefined);
    expect(await pintar()).not.toContain("¿Prefieres que te avisemos?");
    vi.stubEnv("ALERTAS_ABIERTAS", "1");
    const html = await pintar();
    expect(html).toContain("¿Prefieres que te avisemos?");
    expect(html).toContain('href="/oportunidades/alerta"');
    vi.unstubAllEnvs();
  });

  it("a los 10 minutos vuelve a contar: una compra cerrada no se queda", async () => {
    const abiertas = async () =>
      Number(/Ver los (\d+) concursos/.exec(await pintar())?.[1]);
    const antes = await abiertas();
    await obtenerPool().query(
      `UPDATE tenders SET tender_end = '2026-11-24T12:05:00-06:00'
       WHERE nog = 29956382`,
    );
    process.env.RADAR_AHORA = "2026-11-24T12:09:59-06:00";
    expect(await abiertas()).toBe(antes);
    process.env.RADAR_AHORA = "2026-11-24T12:10:00-06:00";
    expect(await abiertas()).toBe(antes - 1);
  });
});
