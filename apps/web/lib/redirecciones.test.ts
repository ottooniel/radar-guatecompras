import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";
import { redireccionV3 } from "./redirecciones";

function redirigir(ruta: string): { status: number; destino: string | null } {
  const respuesta = proxy(new NextRequest(`https://radar.example${ruta}`));
  const destino = respuesta.headers.get("location");
  return {
    status: respuesta.status,
    destino:
      destino === null ? null : destino.replace("https://radar.example", ""),
  };
}

describe("número de NOG en la bandeja", () => {
  it("q con solo un NOG de 7 a 9 dígitos va a su detalle con 307", () => {
    expect(redirigir("/oportunidades?q=25454005")).toEqual({
      status: 307,
      destino: "/oportunidades/25454005",
    });
    expect(redirigir("/oportunidades?q=%2012345678%20&vista=todas")).toEqual({
      status: 307,
      destino: "/oportunidades/12345678",
    });
  });

  it.each([
    "/oportunidades?q=123456",
    "/oportunidades?q=1234567890",
    "/oportunidades?q=0123456",
    "/oportunidades?q=25454005+cloro",
    "/oportunidades?q=25454005&q=1",
    "/oportunidades",
    "/analisis?q=25454005",
  ])("%s sigue de largo", (ruta) => {
    expect(redirigir(ruta)).toEqual({ status: 200, destino: null });
  });
});

describe("redirecciones de la interfaz v3", () => {
  it("la ficha vieja va a la ficha de Análisis con 308", () => {
    expect(redirigir("/proceso/32009046")).toEqual({
      status: 308,
      destino: "/analisis/proceso/32009046",
    });
  });

  it("una búsqueda vieja va a Explorar con sus filtros", () => {
    expect(redirigir("/?q=cloro&departamento=Guatemala")).toEqual({
      status: 308,
      destino: "/analisis?q=cloro&departamento=Guatemala",
    });
  });

  it("Inicio sin parámetros de la búsqueda vieja no redirige", () => {
    for (const ruta of ["/", "/?utm_source=whatsapp"]) {
      const { status, destino } = redirigir(ruta);
      expect(destino).toBeNull();
      expect(status).toBe(200);
    }
  });

  it("fechas a mes; lo que no tiene equivalente se descarta", () => {
    const destino = (consulta: string) =>
      redireccionV3("/", new URLSearchParams(consulta));
    expect(
      destino(
        "q=diésel&modalidad=Compra+Directa&desde=2026-07-15&hasta=2026-11-02&estado=Terminado+adjudicado&categoria=goods&adjudicacion=1&pagina=3",
      ),
    ).toBe(
      "/analisis?q=di%C3%A9sel&modalidad=Compra+Directa&desde=2026-07&hasta=2026-11",
    );
    expect(destino("estado=Adjudicado&pagina=2")).toBe("/analisis");
    expect(destino("q=+&desde=ayer")).toBe("/analisis");
  });

  it("un valor que Explorar rechazaría se descarta y no rompe", () => {
    const destino = (consulta: string) =>
      redireccionV3("/", new URLSearchParams(consulta));
    expect(destino(`q=${"a".repeat(201)}&departamento=Peten`)).toBe(
      "/analisis?departamento=Peten",
    );
  });

  it("desde posterior a hasta: se intercambian", () => {
    expect(
      redireccionV3(
        "/",
        new URLSearchParams("desde=2026-11-01&hasta=2026-07-01"),
      ),
    ).toBe("/analisis?desde=2026-07&hasta=2026-11");
  });

  it("estado=Vigente va a la bandeja con q y departamento", () => {
    const destino = (consulta: string) =>
      redireccionV3("/", new URLSearchParams(consulta));
    expect(
      destino(
        "q=cloro&departamento=Peten&estado=Vigente&modalidad=Compra+Directa&desde=2026-07-15&pagina=2",
      ),
    ).toBe("/oportunidades?q=cloro&departamento=Peten");
    expect(destino("estado=Vigente")).toBe("/oportunidades");
    expect(destino("estado=Vigente&departamento=Marte")).toBe("/oportunidades");
    expect(redirigir("/?estado=Vigente&q=cloro")).toEqual({
      status: 308,
      destino: "/oportunidades?q=cloro",
    });
  });

  it("solo la ficha y la raíz", () => {
    expect(redireccionV3("/analisis", new URLSearchParams("q=x"))).toBeNull();
    expect(redireccionV3("/procesos/1", new URLSearchParams())).toBeNull();
  });
});

describe("host canónico", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("en producción la redirección usa SITIO_URL y no el Host", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("SITIO_URL", "https://radar.example");
    for (const ruta of ["/oportunidades?q=25454005", "/proceso/32009046"]) {
      const respuesta = proxy(
        new NextRequest(`https://malo.example${ruta}`, {
          headers: { host: "malo.example" },
        }),
      );
      expect(respuesta.headers.get("location")).toMatch(
        /^https:\/\/radar\.example\//,
      );
    }
  });

  it("fuera de producción, sin SITIO_URL, sigue el host de la petición", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("SITIO_URL", "");
    const respuesta = proxy(
      new NextRequest("https://vista.example/proceso/32009046"),
    );
    expect(respuesta.headers.get("location")).toBe(
      "https://vista.example/analisis/proceso/32009046",
    );
  });
});
