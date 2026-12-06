import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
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
        "q=diésel&modalidad=Compra+Directa&desde=2026-07-15&hasta=2026-11-02&estado=Vigente&categoria=goods&adjudicacion=1&pagina=3",
      ),
    ).toBe(
      "/analisis?q=di%C3%A9sel&modalidad=Compra+Directa&desde=2026-07&hasta=2026-11",
    );
    expect(destino("estado=Vigente&pagina=2")).toBe("/analisis");
    expect(destino("q=+&desde=ayer")).toBe("/analisis");
  });

  it("un valor que Explorar rechazaría se descarta y no rompe", () => {
    const destino = (consulta: string) =>
      redireccionV3("/", new URLSearchParams(consulta));
    expect(destino(`q=${"a".repeat(201)}&departamento=Peten`)).toBe(
      "/analisis?departamento=Peten",
    );
    expect(destino("desde=2026-11-01&hasta=2026-07-01")).toBe(
      "/analisis?desde=2026-11",
    );
  });

  it("solo la ficha y la raíz", () => {
    expect(redireccionV3("/analisis", new URLSearchParams("q=x"))).toBeNull();
    expect(redireccionV3("/procesos/1", new URLSearchParams())).toBeNull();
  });
});
