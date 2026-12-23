import type { AnchorHTMLAttributes, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ruta = vi.hoisted(() => ({ actual: "/", search: "" }));

vi.mock("next/navigation", () => ({
  usePathname: () => ruta.actual,
  useRouter: () => ({ refresh: () => undefined }),
  useSearchParams: () => new URLSearchParams(ruta.search),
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

import ErrorConsulta from "@/app/(v4)/error";
import { Encabezado } from "./Encabezado";
import { MarcoV4 } from "./MarcoV4";

function actual(html: string): string[] {
  return [
    ...html
      .split("</nav>")[0]!
      .matchAll(/<a href="([^"]+)" aria-current="page"/g),
  ].map((m) => m[1] ?? "");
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

  it("v6.2: Inicio ya no enlaza «Acerca de los datos»", () => {
    expect(renderToStaticMarkup(<Encabezado />)).not.toContain("#datos");
  });

  it("no confunde rutas que solo empiezan igual", () => {
    ruta.actual = "/analisis-viejo";
    expect(actual(renderToStaticMarkup(<Encabezado />))).toEqual([]);
  });
});

describe("MarcoV4", () => {
  it("fija el módulo y muestra la fecha de los datos", () => {
    const html = renderToStaticMarkup(
      <MarcoV4
        modulo="an"
        actualizacion="2026-11-28T09:30:00Z"
        atrasada={false}
      >
        <h1>Hola</h1>
      </MarcoV4>,
    );
    expect(html).toContain('<div class="rg" data-mod="an">');
    expect(html).toContain('<main class="page" id="contenido" tabindex="-1">');
    expect(html).toContain('href="#contenido"');
    expect(html).toContain("Última carga: 28 de noviembre");
    expect(html).toContain('<a href="/privacidad">Privacidad</a>');
    expect(html).toContain('<a href="/terminos">Términos de uso</a>');
    expect(html).not.toContain("se atrasó");
    expect(html).toContain("no es un sitio del Gobierno de Guatemala.");
  });

  it("omite la carga sin fecha de actualización", () => {
    const html = renderToStaticMarkup(
      <MarcoV4 actualizacion={null} atrasada={false}>
        <p>x</p>
      </MarcoV4>,
    );
    expect(html).not.toContain("Última carga");
    expect(html).not.toContain("data-mod");
  });
});

describe("estados compartidos", () => {
  it("la carga de hoy se atrasó", () => {
    const html = renderToStaticMarkup(
      <MarcoV4 modulo="op" actualizacion="2026-11-27T09:30:00Z" atrasada>
        <p>x</p>
      </MarcoV4>,
    );
    expect(html).toContain(
      '<p class="strip">Datos al 27 de noviembre. La actualización de hoy se atrasó; lo que ves puede no incluir compras de esta mañana.</p>',
    );
  });

  it("Radar tardó en responder, con el color de la vista y la búsqueda", () => {
    ruta.actual = "/analisis";
    ruta.search = "";
    const html = renderToStaticMarkup(
      <ErrorConsulta retry={() => undefined} />,
    );
    expect(html).toContain('data-mod="an"');
    expect(html).toContain("Radar tardó en responder");
    expect(html).toContain("Vuelve a intentar; tus filtros siguen aquí.");
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Reintentar");
    expect(html).not.toContain("base de datos");
    ruta.actual = "/oportunidades";
    ruta.search = "q=cloro";
    expect(
      renderToStaticMarkup(<ErrorConsulta retry={() => undefined} />),
    ).toContain("Vuelve a intentar; tu búsqueda «cloro» sigue aquí.");
  });
});
