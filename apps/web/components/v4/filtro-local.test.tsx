import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FiltroLocal } from "./FiltroLocal";

describe("FiltroLocal", () => {
  it("pinta el buscador y no muestra el aviso vacío al inicio", () => {
    const html = renderToStaticMarkup(
      <FiltroLocal etiqueta="Buscar en esta tabla">
        <table>
          <tbody>
            <tr>
              <td>Guantes</td>
            </tr>
          </tbody>
        </table>
      </FiltroLocal>,
    );
    expect(html).toContain("Buscar en esta tabla");
    expect(html).not.toContain("Sin coincidencias en esta página.");
  });
});
