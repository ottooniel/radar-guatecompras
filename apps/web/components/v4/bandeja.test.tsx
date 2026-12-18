import type { Parecidas, Plazo } from "@radar-guatecompras/core/estimacion";
import type {
  CompraAbierta,
  PaginaAbiertas,
} from "@radar-guatecompras/core/oportunidades";
import { leerBandeja } from "@radar-guatecompras/core/parametros";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));

import { Bandeja } from "./Bandeja";
import { Datos, FilaCompra } from "./FilaCompra";

const AHORA = new Date("2026-11-24T12:00:00-06:00");

const PLAZO: Plazo = {
  n: 31,
  mediana: 6,
  p25: 5,
  p75: 8,
  minimo: 2,
  maximo: 12,
};

const COMPRA: CompraAbierta = {
  nog: "32146396",
  titulo: "COMPRA DE CLORO",
  entidad: "MUNICIPALIDAD DE CHISEC, ALTA VERAPAZ",
  unidad: "ENCARGADO DE COMPRAS",
  departamento: "ALTA VERAPAZ",
  modalidad: "Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)",
  productos: 1,
  fechaPublicacion: "2026-11-23T20:05:09.000Z",
  nueva: true,
  coincide: ["cloro"],
  plazo: PLAZO,
  parecidas: null,
  casiIguales: 0,
};

function parecidas(n: number): Parecidas {
  return n === 0
    ? { n, mediana: null, p25: null, p75: null, minimo: null, maximo: null }
    : {
        n,
        mediana: "8100.00",
        p25: "5900.00",
        p75: "11700.00",
        minimo: "2480.00",
        maximo: "18400.50",
      };
}

/** Textos de la versión ancha (w) y de celular (n), como los deja el CSS. */
function textos(html: string): { w: string; n: string } {
  const sin = (otra: string) =>
    html
      .replace(
        new RegExp(`<span class="(?:sub )?${otra}-only">[^<]*</span>`, "g"),
        "",
      )
      .replace(/(?:<[^>]+>)+/g, "|");
  return { w: sin("n"), n: sin("w") };
}

function datos(plazo: Plazo | null, par: Parecidas | null, meses = 5) {
  return textos(
    renderToStaticMarkup(
      <Datos compra={{ plazo, parecidas: par }} meses={meses} />,
    ),
  );
}

describe("plazo habitual", () => {
  it("mediana", () => {
    const { w, n } = datos(PLAZO, parecidas(0));
    for (const html of [w, n]) {
      expect(html).toContain("|Plazo habitual|6 días|entre 5 y 8 días|");
    }
    expect(w).not.toMatch(/mediana\)|la mitad|estimado con/);
  });

  it("insuficiente", () => {
    const { w } = datos({ ...PLAZO, n: 2, minimo: 2, maximo: 4 }, parecidas(0));
    expect(w).toContain(
      "|Plazo habitual|Sin datos suficientes|pocas compras anteriores|",
    );
  });

  it("sin datos", () => {
    expect(datos(null, parecidas(0)).w).toContain("|Plazo habitual|Sin datos|");
  });
});

describe("compras parecidas aquí", () => {
  it.each([
    [0, "Ninguna en 5 meses|", "ninguna|"],
    [1, "1 en 5 meses|por Q2,480|", "1|por Q2,480|"],
    [2, "2 en 5 meses|de Q2,480 a Q18,401|", "2|de Q2,480 a Q18,401|"],
    [4, "4 en 5 meses|de Q2,480 a Q18,401|", "4|de Q2,480 a Q18,401|"],
    [
      5,
      "5 en 5 meses|mediana Q8,100 · la mitad, entre Q5,900 y Q11,700|",
      "5|mediana Q8,100 · la mitad, entre Q5,900 y Q11,700|",
    ],
  ])("%i", (n, ancha, celular) => {
    const texto = datos(null, parecidas(n));
    expect(texto.w).toContain(`|Compras parecidas aquí|${ancha}`);
    expect(texto.n).toContain(`|Parecidas aquí|${celular}`);
  });

  it("el periodo sale de los meses cargados", () => {
    expect(datos(null, parecidas(0), 1).w).toContain("|Ninguna en 1 mes|");
    expect(datos(null, parecidas(4), 3).w).toContain("|4 en 3 meses|");
    expect(datos(null, parecidas(4), 0).w).toContain("|4|de ");
  });

  it("sin unidad o rubro", () => {
    expect(datos(PLAZO, null).w).toContain("|Sin datos suficientes|");
  });
});

it("una compra: nueva, publicada, quién, modalidad corta y coincidencias", () => {
  const html = renderToStaticMarkup(
    <ol>
      <FilaCompra compra={COMPRA} meses={5} ahora={AHORA} />
    </ol>,
  );
  const { w, n } = textos(html);
  expect(html).toContain('href="/oportunidades/32146396"');
  // <Pendiente> atenúa la fila mientras abre el detalle.
  expect(html).toContain('<li class="it" id="compra-32146396">');
  expect(html).toContain('aria-label="Guardar: Compra de cloro"');
  expect(w).toContain("|Nueva · |Publicada ayer|");
  expect(w).toContain(
    "|Municipalidad de Chisec, Alta Verapaz · Encargado de compras|",
  );
  expect(w).toContain(
    "|Compra directa con oferta electrónica\u00a0· 1 producto\u00a0· NOG\u00a032146396|",
  );
  expect(n).toContain("|Compra directa\u00a0· 1 producto");
  expect(w).toContain("|Coincide con |cloro|");
});

describe("bandeja", () => {
  const PAGINA: PaginaAbiertas = {
    total: 41,
    nuevas: 0,
    nuevasDiaAnterior: 4,
    consultaVacia: false,
    meses: 5,
    filas: null,
    compras: [],
  };

  function pintar(
    consulta: string,
    pagina: Partial<PaginaAbiertas> = {},
    guardadas: PaginaAbiertas | null = null,
    alertas = true,
  ): string {
    const leido = leerBandeja(new URLSearchParams(consulta));
    if (!leido.ok) {
      throw new Error(leido.error);
    }
    return renderToStaticMarkup(
      <Bandeja
        busqueda={leido.busqueda}
        pagina={{ ...PAGINA, ...pagina }}
        guardadas={guardadas}
        tamano={20}
        actualizacion="2026-11-24T09:30:00Z"
        ahora={AHORA}
        alertas={alertas}
      />,
    );
  }

  it("con las alertas apagadas no ofrece ni menciona alertas ni correos", () => {
    for (const consulta of ["", "q=cloro&departamento=Guatemala"]) {
      const html = pintar(consulta, { compras: [COMPRA] }, null, false);
      expect(html).not.toMatch(/alerta|correo|te avisa|cada mañana/i);
    }
  });

  describe("«¿Te sirve?» en la bandeja de una alerta", () => {
    const sirve = (
      respuestas: Record<string, "si" | "no">,
      alertas = true,
    ): string => {
      const leido = leerBandeja(new URLSearchParams("vista=todas"));
      if (!leido.ok) {
        throw new Error(leido.error);
      }
      return renderToStaticMarkup(
        <Bandeja
          busqueda={leido.busqueda}
          pagina={{ ...PAGINA, compras: [COMPRA] }}
          guardadas={null}
          tamano={20}
          actualizacion="2026-11-24T09:30:00Z"
          ahora={AHORA}
          alertas={alertas}
          alerta={{
            ver: "token",
            nombre: "Cloro",
            frecuencia: "diaria",
            activa: true,
            respuestas,
          }}
        />,
      );
    };
    const presionados = (html: string) =>
      [...html.matchAll(/aria-pressed="true"[^>]*>([^<]+)</g)].map((m) => m[1]);

    it("sin respuesta: nada presionado y dice para qué sirve", () => {
      const html = sirve({});
      expect(html).toContain("¿Te sirve?");
      expect(presionados(html)).toEqual([]);
      expect(html).toContain(
        "Nos ayuda a mejorar tus avisos. No oculta ninguna compra.",
      );
      expect(html).toMatch(/aria-live="polite"/);
    });

    it("con respuesta «si», Sí presionado", () => {
      expect(presionados(sirve({ [COMPRA.nog]: "si" }))).toEqual(["Sí"]);
    });

    it("con las alertas apagadas no aparece", () => {
      expect(sirve({}, false)).not.toContain("¿Te sirve?");
    });
  });

  it("v4.2: casi iguales en una fila con «Ver las N» que filtra", () => {
    const html = pintar("q=supervision&vista=todas", {
      total: 41,
      filas: 22,
      compras: [
        {
          ...COMPRA,
          nog: "30576954",
          titulo: "S-027-2026 SUPERVISIÓN DE PROYECTOS DE OBRA CIVIL",
          casiIguales: 20,
        },
        COMPRA,
      ],
    });
    expect(html).toContain('<li class="grp" id="compra-30576954">');
    expect(html).toContain("20 compras casi iguales · ");
    // 20 en total: la fila muestra una y la insignia cuenta las otras 19.
    expect(html).toContain(">+19</span>");
    expect(html).toContain(
      "S-027-2026 Supervisión de proyectos de obra civil, publicadas ayer. Mismo título salvo el número.",
    );
    expect(html).toContain(
      'href="/oportunidades?q=supervision&amp;vista=todas&amp;grupo=30576954">Ver las 20</a>',
    );
    // La otra compra va como siempre; se pagina por filas, no por compras.
    expect(html).toContain('id="compra-32146396"');
    expect(html).toContain("De la 1 a la 20 de 22.");
  });

  it("v4.2: con grupo, la nota y la salida a todas; las pestañas lo quitan", () => {
    const html = pintar("q=supervision&vista=todas&grupo=30576954", {
      filas: 20,
      compras: [COMPRA],
    });
    expect(html).toContain("20 compras casi iguales: misma unidad");
    expect(html).toContain(
      'href="/oportunidades?q=supervision&amp;vista=todas">Ver todas las compras</a>',
    );
    expect(html).toContain(
      'href="/oportunidades?q=supervision&amp;vista=nuevas"',
    );
    expect(html).not.toMatch(/vista=nuevas&amp;grupo/);
  });

  it("sin búsqueda invita a buscar o a crear la alerta", () => {
    const html = pintar("", { compras: [COMPRA] });
    expect(html).toContain("Busca las compras de tu rubro");
    expect(html).toContain(
      "Escribe qué vendes y dónde entregas para ver solo tus compras.",
    );
    expect(html).toContain(
      "cada mañana te mandamos las compras abiertas nuevas que publicó Guatecompras",
    );
    expect(html).not.toMatch(/antes de que cierre/);
    expect(html).toMatch(/<form[^>]*action="\/oportunidades"[^>]*method="get"/);
    expect(html).toMatch(/<option value=""[^>]*>Todo el país<\/option>/);
    expect(html).not.toContain("Cambiar");
    expect(html).toMatch(
      /href="\/oportunidades\/alerta">Crear mi alerta gratis/,
    );
    expect(html).not.toContain("Tu búsqueda");
    // v4.2: la nota va plegada en <details class="how">.
    expect(html).toContain(
      '<details class="how"><summary>Cómo calculamos el plazo y las compras parecidas</summary>',
    );
    expect(html).toContain(
      "El cierre oficial está en la ficha de Guatecompras.",
    );
    expect(html).toContain("misma unidad y el mismo rubro");
    expect(html).toContain("adjudicadas en los últimos 5 meses cargados;");
    expect(pintar("", { meses: 1 })).toContain("en el último mes cargado;");
  });

  it("con búsqueda dice qué se busca y la lleva en cada enlace", () => {
    const html = pintar(
      "q=cloro&departamento=Guatemala&departamento=Sacatepéquez&excluir=piscina&vista=todas&pagina=2",
      { compras: [COMPRA] },
    );
    expect(html).toContain("Tu búsqueda");
    expect(html).toContain("Guatemala y Sacatepéquez");
    expect(html).toContain("Sin: piscina");
    expect(html).not.toContain("Busca las compras de tu rubro");
    // «Cambiar» abre el formulario con la búsqueda cargada; excluir viaja oculto.
    expect(html).toContain("<summary");
    expect(html).toContain('value="cloro"');
    expect(html).toMatch(/<option value="Guatemala" selected="">/);
    expect(html).toContain(
      '<input type="hidden" name="excluir" value="piscina"/>',
    );
    expect(html).toContain("De la 21 a la 40 de 41.");
    const base =
      "/oportunidades?q=cloro&amp;departamento=Guatemala&amp;departamento=Sacatep%C3%A9quez&amp;excluir=piscina&amp;vista=";
    expect(html).toContain(`href="${base}todas&amp;pagina=3"`);
    expect(html).toContain(`href="${base}nuevas"`);
  });

  it("«Cambiar» conserva los demás departamentos como casillas marcadas", () => {
    const html = pintar(
      "q=cloro&departamento=Guatemala&departamento=Sacatepéquez&departamento=Escuintla",
    );
    expect(html).toMatch(/<option value="Guatemala" selected="">/);
    expect(html).toContain("También:");
    for (const otro of ["Sacatepéquez", "Escuintla"]) {
      expect(html).toContain(
        `<input type="checkbox" name="departamento" checked="" value="${otro}"/>${otro}`,
      );
    }
    expect(pintar("q=cloro&departamento=Guatemala")).not.toContain("También:");
  });

  it("hoy no hay compras nuevas", () => {
    expect(pintar("q=cloro")).toContain(
      "No hubo compras nuevas de cloro desde ayer a las 7:00 a. m. El día anterior llegaron 4.",
    );
    expect(pintar("q=cloro", { nuevasDiaAnterior: 0 })).toContain(
      "El día anterior tampoco llegaron.",
    );
  });

  it("guardadas: vacío y las que ya cerraron", () => {
    const vacia = { ...PAGINA, total: 0 };
    expect(pintar("vista=guardadas", {}, vacia)).toContain(
      "Todavía no guardas compras.",
    );
    expect(pintar("vista=guardadas", {}, vacia)).toContain(
      "Se guardan solo en este navegador.",
    );
    expect(pintar("vista=todas")).not.toContain("solo en este navegador");
    expect(pintar("vista=guardadas&nog=1,2", {}, vacia)).toContain(
      "2 compras guardadas ya no están abiertas.",
    );
  });

  it("solo palabras comunes", () => {
    expect(pintar("q=de la", { total: 0, consultaVacia: true })).toContain(
      "no tiene palabras que se puedan buscar",
    );
  });
});
