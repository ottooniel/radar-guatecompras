import { renderToStaticMarkup } from "react-dom/server";
import { it, expect } from "vitest";
import {
  alinearAncla,
  desplazarPestana,
  panelDeAncla,
  PestanasPanel,
  siguiente,
} from "./PestanasPanel";
it("sin JavaScript muestra todos los paneles con título", () => {
  const html = renderToStaticMarkup(
    <PestanasPanel
      nombre="Datos"
      hash
      paneles={["uno", "dos"].map((id) => ({
        id,
        rotulo: id,
        contenido: <p>{id}</p>,
      }))}
    />,
  );
  for (const id of ["uno", "dos"])
    expect(html).toContain("<h2>" + id + "</h2><p>" + id + "</p>");
  expect(html).not.toContain("hidden");
  // v4.css no la muestra hasta hidratar: sin JavaScript no respondería.
  expect(html).toMatch(/role="tablist"[^>]* data-espera=""/);
});
it("recorre las pestañas y respeta Tab", () => {
  expect(siguiente("ArrowLeft", 0, 3)).toBe(2);
  expect(siguiente("ArrowRight", 2, 3)).toBe(0);
  expect(siguiente("Home", 1, 3)).toBe(0);
  expect(siguiente("End", 1, 3)).toBe(2);
  expect(siguiente("Tab", 1, 3)).toBeNull();
});

const paneles = ["uno", "dos", "tres"].map((id) => ({ id }));
it("sin ancla abre la primera pestaña; un ancla ajena conserva la actual", () => {
  const tres = panelDeAncla(paneles, { id: "tres", parentElement: null }, null);
  expect(tres).toBe(2);
  expect(
    panelDeAncla(paneles, { id: "contenido", parentElement: null }, tres),
  ).toBe(2);
  expect(panelDeAncla(paneles, null, tres)).toBe(0);
});
it("desplaza solo la fila hasta mostrar la pestaña completa", () => {
  const fila = {
    scrollLeft: 0,
    getBoundingClientRect: () => ({ left: 0, right: 360 }) as DOMRect,
  };
  desplazarPestana(fila, {
    getBoundingClientRect: () => ({ left: 308, right: 473 }) as DOMRect,
  });
  expect(fila.scrollLeft).toBe(113);
  fila.scrollLeft = 113;
  desplazarPestana(fila, {
    getBoundingClientRect: () => ({ left: -20, right: 80 }) as DOMRect,
  });
  expect(fila.scrollLeft).toBe(93);
});
it("activa el panel que contiene el destino del fragmento", () => {
  const dos = { id: "dos", parentElement: null };
  const destino = {
    id: "tabla",
    parentElement: { id: "", parentElement: dos },
  };
  expect(panelDeAncla(paneles, destino, 2)).toBe(1);
});
it("abre la primera pestaña al entrar por un ancla ajena", () => {
  expect(panelDeAncla(paneles, { id: "calc", parentElement: null }, null)).toBe(
    0,
  );
});

it("solo alinea el ancla al entrar, sin desplazar al cambiar de panel o restaurar la página", () => {
  expect(alinearAncla(true, "navigate")).toBe(true);
  expect(alinearAncla(false, "navigate")).toBe(false);
  expect(alinearAncla(true, "reload")).toBe(false);
  expect(alinearAncla(true, "back_forward")).toBe(false);
});
