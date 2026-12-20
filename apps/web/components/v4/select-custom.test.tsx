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
    expect(html).toContain('name="departamento"');
    expect(html).toContain('value="Escuintla"');
    expect(html).toContain("<noscript>");
    expect(html).toContain('role="combobox"');
  });
});
