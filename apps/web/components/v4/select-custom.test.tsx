import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SelectCustom } from "./SelectCustom";

describe("SelectCustom", () => {
  it("expone combobox, valor oculto y lista nativa sin JS", () => {
    const html = renderToStaticMarkup(
      <SelectCustom
        id="d"
        name="departamento"
        labelledBy="d-l"
        defaultValue="Escuintla"
        options={[
          { valor: "", nombre: "Todo el país" },
          { valor: "Escuintla", nombre: "Escuintla" },
        ]}
      />,
    );
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('value="Escuintla"');
    expect(html).toContain("<noscript>");
    expect(html).toContain('role="combobox"');
    expect(html.match(/name="departamento"/g)).toHaveLength(1);
    expect(html).toContain('id="d-nativo"');
  });

  it("el combobox apunta a la lista y comparte su etiqueta", () => {
    const html = renderToStaticMarkup(
      <SelectCustom
        id="d"
        name="departamento"
        labelledBy="d-l"
        defaultValue=""
        options={[{ valor: "", nombre: "Todo el país" }]}
      />,
    );
    expect(html).toContain('aria-labelledby="d-l"');
    expect(html).toContain("aria-controls=");
    expect(html).toContain('aria-haspopup="listbox"');
  });
});
