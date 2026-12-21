import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { sinSignosColgantes, TituloColapsable } from "./TituloColapsable";

describe("TituloColapsable", () => {
  it("conserva el punto final si el título no está cortado", () => {
    const html = renderToStaticMarkup(
      <TituloColapsable titulo="Compra de cloro." />,
    );
    expect(html).toContain(">Compra de cloro.<");
  });

  it("quita signos colgantes solo para el recorte", () => {
    expect(sinSignosColgantes("Compra de cloro.")).toBe("Compra de cloro");
    expect(sinSignosColgantes("Compra de cloro;")).toBe("Compra de cloro");
  });
});
