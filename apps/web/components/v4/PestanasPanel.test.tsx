import { renderToStaticMarkup } from "react-dom/server";
import { it, expect } from "vitest";
import { PestanasPanel, siguiente } from "./PestanasPanel";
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
  expect(html).not.toMatch(/hidden|tablist/);
});
it("recorre las pestañas y respeta Tab", () => {
  expect(siguiente("ArrowLeft", 0, 3)).toBe(2);
  expect(siguiente("ArrowRight", 2, 3)).toBe(0);
  expect(siguiente("Home", 1, 3)).toBe(0);
  expect(siguiente("End", 1, 3)).toBe(2);
  expect(siguiente("Tab", 1, 3)).toBeNull();
});
