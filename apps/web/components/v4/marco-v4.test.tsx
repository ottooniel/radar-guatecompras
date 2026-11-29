import type { AnchorHTMLAttributes, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ruta = vi.hoisted(() => ({ actual: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => ruta.actual,
}));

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

import { Encabezado } from "./Encabezado";
import { MarcoV4 } from "./MarcoV4";

function actual(html: string): string[] {
  return [...html.matchAll(/<a href="([^"]+)" aria-current="page"/g)].map(
    (m) => m[1] ?? "",
  );
}

describe("Encabezado", () => {
  beforeEach(() => {
    ruta.actual = "/";
  });

  it("enlaza las dos vistas", () => {
    const html = renderToStaticMarkup(<Encabezado />);
    expect(html).toContain('href="/oportunidades"');
    expect(html).toContain('href="/analisis"');
    expect(html).toContain('aria-label="Vistas"');
    expect(actual(html)).toEqual([]);
  });

  it("marca la vista actual, también en subrutas", () => {
    ruta.actual = "/oportunidades";
    expect(actual(renderToStaticMarkup(<Encabezado />))).toEqual([
      "/oportunidades",
    ]);
    ruta.actual = "/analisis/proceso/900000001";
    expect(actual(renderToStaticMarkup(<Encabezado />))).toEqual(["/analisis"]);
  });

  it("no confunde rutas que solo empiezan igual", () => {
    ruta.actual = "/analisis-viejo";
    expect(actual(renderToStaticMarkup(<Encabezado />))).toEqual([]);
  });
});

describe("MarcoV4", () => {
  it("fija el módulo y muestra la fecha de los datos", () => {
    const html = renderToStaticMarkup(
      <MarcoV4 modulo="an" actualizacion="2026-11-28T09:30:00Z">
        <h1>Hola</h1>
      </MarcoV4>,
    );
    expect(html).toContain('<div class="rg" data-mod="an">');
    expect(html).toContain('<main class="page" id="contenido" tabindex="-1">');
    expect(html).toContain('href="#contenido"');
    expect(html).toContain("Datos al 28 de noviembre.");
    expect(html).toContain("Sitio independiente, no oficial.");
  });

  it("dice cuando no hay fecha de actualización", () => {
    const html = renderToStaticMarkup(
      <MarcoV4 actualizacion={null}>
        <p>x</p>
      </MarcoV4>,
    );
    expect(html).toContain("Sin fecha de actualización.");
    expect(html).not.toContain("data-mod");
  });
});
