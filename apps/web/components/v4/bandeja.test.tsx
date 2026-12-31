import { palabrasDeTexto } from "@radar-guatecompras/core/alerta-borrador";
import type { Parecidas, Plazo } from "@radar-guatecompras/core/estimacion";
import { VALORES_MODALIDAD } from "@radar-guatecompras/core/modalidades";
import type {
  CompraAbierta,
  PaginaAbiertas,
} from "@radar-guatecompras/core/oportunidades";
import { leerBandeja } from "@radar-guatecompras/core/parametros";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => undefined, push: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));
// El de verdad; así se ve además con qué frase lo llama la página.
vi.mock("./AvisoBandeja", async (importar) => {
  const real = await importar<typeof import("./AvisoBandeja")>();
  return { AvisoBandeja: vi.fn(real.AvisoBandeja) };
});

import { AvisoBandeja } from "./AvisoBandeja";
import { Bandeja } from "./Bandeja";
import { FilaCompra, FilaGrupo, MontoTipico } from "./FilaCompra";

const AHORA = new Date("2026-11-24T12:00:00-06:00");
const TODAS = VALORES_MODALIDAD.map((m) => `&amp;modalidad=${m}`).join("");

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
  enTitulo: true,
  plazo: PLAZO,
  parecidas: null,
  pocasOfertas: null,
  casiIguales: 0,
  cierrePublicado: null,
  cierresDistintos: false,
  modalidadesDistintas: false,
};

function parecidas(
  n: number,
  base: Parecidas["base"] = "unidad_rubro",
): Parecidas {
  return n === 0
    ? {
        base,
        n,
        mediana: null,
        p25: null,
        p75: null,
        minimo: null,
        maximo: null,
      }
    : {
        base,
        n,
        mediana: "8100.00",
        p25: "5900.00",
        p75: "11700.00",
        minimo: "2480.00",
        maximo: "18400.50",
      };
}

const POCAS = { terminadas: 20, conUnaONinguna: 17 };

it("«Suele recibir pocas ofertas» solo con la señal, y no en un grupo", () => {
  const ETIQUETA = "Suele recibir pocas ofertas";
  const con = { ...COMPRA, pocasOfertas: POCAS };
  const fila = (compra: CompraAbierta) =>
    renderToStaticMarkup(
      <FilaCompra compra={compra} meses={5} ahora={AHORA} />,
    );
  expect(fila(con)).toContain(`<span>${ETIQUETA}</span>`);
  expect(fila(COMPRA)).not.toContain(ETIQUETA);
  expect(
    renderToStaticMarkup(
      <FilaGrupo
        compra={{ ...con, casiIguales: 3 }}
        ahora={AHORA}
        href="/oportunidades"
      />,
    ),
  ).not.toContain(ETIQUETA);
});

/** El texto visible, con «|» donde había etiquetas. */
function texto(html: string): string {
  return html.replace(/(?:<[^>]+>)+/g, "|");
}

function monto(par: Parecidas | null, meses = 5) {
  return texto(
    renderToStaticMarkup(<MontoTipico parecidas={par} meses={meses} />),
  );
}

describe("monto típico en la fila (v6.2)", () => {
  it("dice con qué base se comparó", () => {
    expect(monto(parecidas(5, "producto"))).toContain(
      "|Mediana · misma descripción|",
    );
    expect(monto(parecidas(5))).toContain("|Mediana · unidad y rubro|");
    const ejemplo = renderToStaticMarkup(
      <MontoTipico parecidas={parecidas(5, "producto")} meses={0} ejemplo />,
    );
    expect(ejemplo).toContain(
      "Monto típico, 5 compras con la misma descripción",
    );
    expect(ejemplo).toContain(
      'aria-label="Monto típico de compras con la misma descripción:',
    );
  });

  it.each([
    [0, "|Sin compras parecidas|Ninguna en los últimos 5 meses.|"],
    [1, "|Pocas compras|1 compra parecida, por Q2,480. Misma unidad y rubro.|"],
    [
      4,
      "|Pocas compras|4 compras parecidas, de Q2,480 a Q18,401. Misma unidad y rubro.|",
    ],
  ])("%i", (n, esperado) => {
    expect(monto(parecidas(n))).toContain(esperado);
  });

  it("5 o más: mediana, mitad, cantidad y base en palabras", () => {
    expect(monto(parecidas(5))).toContain(
      "|Q8,100|La mitad de 5 compras: Q5,900 a Q11,700.|Mediana · unidad y rubro|",
    );
    expect(
      renderToStaticMarkup(<MontoTipico parecidas={parecidas(5)} meses={5} />),
    ).not.toContain('role="img"');
  });

  it("el periodo sale de los meses cargados", () => {
    expect(monto(parecidas(0), 1)).toContain("|Ninguna en el último mes.|");
  });

  it("sin unidad o rubro", () => {
    expect(monto(null)).toContain("|Sin datos para comparar|");
  });
});

it("un concurso: título, unidad y entidad, modalidad corta, NOG y fecha", () => {
  const html = renderToStaticMarkup(
    <ol>
      <FilaCompra compra={COMPRA} meses={5} ahora={AHORA} />
    </ol>,
  );
  const t = texto(html);
  expect(html).toContain('href="/oportunidades/32146396"');
  // <Pendiente> atenúa la fila mientras abre el detalle.
  expect(html).toContain('<li class="it" id="compra-32146396">');
  expect(html).toContain('aria-label="Guardar: Compra de cloro"');
  // Nombres como los escribe la gente: la unidad arriba y la entidad abajo.
  expect(t).toContain(
    "|Encargado de Compras|Municipalidad de Chisec, Alta Verapaz|",
  );
  expect(t).toContain(
    "|NOG |32146396| ·| |Nuevo, publicado ayer|Compra directa|",
  );
  // Una sola vez: en celular cambia de lugar con CSS, no se repite.
  expect(t.match(/Compra directa/g)).toHaveLength(1);
  // v6.2: lo que se repite en todas las filas ya no va en cada una.
  expect(t).not.toMatch(/Coincide con|Plazo habitual|producto/);
});

describe("cierre en la lista", () => {
  const plano = (html: string) => texto(html).replace(/[\u00a0\u202f]/gu, " ");
  const CIERRE = "2026-11-25T08:00:00-06:00";

  it("con fecha publicada, va después de la modalidad", () => {
    const html = renderToStaticMarkup(
      <FilaCompra
        compra={{ ...COMPRA, cierrePublicado: CIERRE }}
        meses={5}
        ahora={AHORA}
      />,
    );
    expect(html).toContain("8:00\u00a0a.\u00a0m.");
    expect(plano(html)).toContain(
      "|Cierre de ofertas|Cierra mañana, 8:00 a. m.|",
    );
  });

  it.each([
    [false, CIERRE, "|Cierran mañana, 8:00 a. m.|"],
    [true, CIERRE, "|El primero cierra mañana, 8:00 a. m.|"],
    [false, null, "|Consúltalo en Guatecompras|"],
  ])("grupo, distintos %s y cierre %s", (cierresDistintos, cierre, dice) => {
    const html = renderToStaticMarkup(
      <FilaGrupo
        compra={{
          ...COMPRA,
          casiIguales: 3,
          cierrePublicado: cierre,
          cierresDistintos,
        }}
        ahora={AHORA}
        href="/oportunidades"
      />,
    );
    expect(plano(html)).toContain(dice);
  });
});

it("un grupo dice su modalidad, o que junta varias", () => {
  const grupo = (modalidadesDistintas: boolean) =>
    texto(
      renderToStaticMarkup(
        <FilaGrupo
          compra={{ ...COMPRA, casiIguales: 3, modalidadesDistintas }}
          ahora={AHORA}
          href="/oportunidades"
        />,
      ),
    );
  expect(grupo(false)).toContain("|Compra directa|Consúltalo");
  expect(grupo(true)).toContain("|Varias modalidades|Consúltalo");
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
    resto: Partial<ComponentProps<typeof Bandeja>> = {},
  ): string {
    const leido = leerBandeja(new URLSearchParams(consulta));
    if (!leido.ok) {
      throw new Error(leido.error);
    }
    return renderToStaticMarkup(
      <Bandeja
        busqueda={leido.busqueda}
        palabras={palabrasDeTexto(leido.busqueda.q ?? "")}
        pagina={{ ...PAGINA, ...pagina }}
        guardadas={guardadas}
        tamano={20}
        por={20}
        actualizacion="2026-11-24T09:30:00Z"
        ahora={AHORA}
        alertas={alertas}
        {...resto}
      />,
    );
  }

  it.each(["todas", "nuevas", "guardadas"])(
    "encabezado en %s: solo cuenta los abiertos de la búsqueda",
    (vista) => {
      const html = pintar(
        "vista=" + vista,
        { total: 31, nuevas: 4 },
        vista === "guardadas" ? { ...PAGINA, total: 0 } : null,
      );
      const encabezado = html.match(/<header>.*?<\/header>/u)?.[0];
      expect(encabezado).toContain("Datos al 24 nov");
      if (vista === "guardadas")
        expect(encabezado).not.toMatch(/\d+ concursos? abiertos?/u);
      else expect(encabezado).toContain("31 concursos abiertos");
    },
  );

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
          palabras={["cloro"]}
          pagina={{ ...PAGINA, compras: [COMPRA] }}
          guardadas={null}
          tamano={20}
          por={20}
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
      [...html.matchAll(/aria-pressed="true"[^>]*>([^<]+)</g)].map((m) =>
        m[1]?.trim(),
      );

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
    expect(html).toContain("20 concursos casi iguales");
    // 20 en total: la fila muestra una y la insignia cuenta las otras 19.
    expect(html).toContain(">+19</span>");
    expect(html).toContain(
      "S-027-2026 Supervisión de proyectos de obra civil, publicados ayer. Mismo título salvo el número.",
    );
    expect(html).toContain(
      'href="/oportunidades?q=supervision&amp;vista=todas&amp;grupo=30576954&amp;por=20">Ver los 20</a>',
    );
    // La otra compra va como siempre; se pagina por filas, no por compras.
    expect(html).toContain('id="compra-32146396"');
    expect(html).toContain("Página 1 de 2");
  });

  it("v4.2: con grupo, la nota y la salida a todas; las pestañas lo quitan", () => {
    const html = pintar("q=supervision&vista=todas&grupo=30576954", {
      filas: 20,
      compras: [COMPRA],
    });
    expect(html).toContain("20 compras casi iguales: misma unidad");
    expect(html).toContain(
      'href="/oportunidades?q=supervision&amp;vista=todas&amp;por=20">Ver todos los concursos</a>',
    );
    expect(html).toContain(
      'href="/oportunidades?q=supervision&amp;vista=nuevas&amp;por=20"',
    );
    expect(html).not.toMatch(/vista=nuevas&amp;grupo/);
  });

  it("grupo con 0, 1 y 2 abiertas", () => {
    const con = (n: number, total = 41) =>
      pintar("vista=todas&grupo=30576954", {
        total,
        filas: n === 0 ? null : n,
        compras: Array.from({ length: n }, (_, i) => ({
          ...COMPRA,
          nog: String(30576954 + i),
        })),
      });
    for (const html of [con(0), con(0, 0)]) {
      expect(html).toContain("Estos concursos ya cerraron.");
      expect(html).toContain(
        'href="/oportunidades?vista=todas&amp;por=20">Ver todos los concursos</a>',
      );
      expect(html).not.toContain("Esta página no existe");
    }
    expect(con(1)).toContain("Queda 1 compra abierta de este grupo.");
    expect(con(1)).not.toContain("casi iguales");
    expect(con(2)).toContain("2 compras casi iguales: misma unidad");
  });

  it("sin búsqueda: el formulario arriba, la alerta y la nota al final", () => {
    const html = pintar("", { compras: [COMPRA] });
    expect(html).toContain("Concursos abiertos");
    // Según la versión de ICU, «a. m.» trae espacio normal o de no separación.
    expect(html.replace(/[\u00a0\u202f]/gu, " ")).toContain(
      "Datos al 24 nov, 3:30 a. m.",
    );
    expect(html).toMatch(/<form[^>]*action="\/oportunidades"[^>]*method="get"/);
    expect(html).toMatch(/<option value=""[^>]*>Todo el país<\/option>/);
    expect(html).toContain("Producto, servicio o NOG");
    expect(html).toContain("Departamento");
    expect(html).toMatch(
      /href="\/oportunidades\/alerta\?desde=[^"&]*">.*Crear alerta por correo/,
    );
    expect(html).toContain("41 concursos abiertos en todo el país.");
    // La explicación del monto va una sola vez, al final.
    expect(html.match(/dónde quedó la mitad/g)).toHaveLength(1);
    expect(html).toContain(
      "La fecha de cierre es la publicada en los datos abiertos y puede cambiar",
    );
    expect(html).toContain("en los últimos 5 meses cargados;");
    expect(pintar("", { meses: 1 })).toContain("en el último mes cargado;");
  });

  it("con búsqueda: el formulario cargado y la búsqueda en cada enlace", () => {
    const html = pintar(
      "q=cloro&departamento=Guatemala&departamento=Sacatepéquez&excluir=piscina&vista=todas&pagina=2",
      { compras: [COMPRA] },
    );
    expect(html).toContain(
      "41 concursos abiertos con «cloro» en Guatemala y Sacatepéquez.",
    );
    expect(html).toContain('value="cloro"');
    expect(html).toMatch(/<option value="Guatemala" selected="">/);
    // «Más filtros» se abre con lo que se excluye cargado.
    expect(html).toMatch(/<details class="bsq-todo mas" open="">/);
    expect(html).toContain('name="excluir" value="piscina"');

    expect(html).toContain(
      `href="/oportunidades/alerta?q=cloro&amp;departamento=Guatemala&amp;departamento=Sacatep%C3%A9quez&amp;excluir=piscina${TODAS}&amp;desde=`,
    );
    expect(html).toContain("Página 2 de 3");
    const base =
      "/oportunidades?q=cloro&amp;departamento=Guatemala&amp;departamento=Sacatep%C3%A9quez&amp;excluir=piscina&amp;vista=";
    expect(html).toContain(`href="${base}todas&amp;pagina=3&amp;por=20"`);
    expect(html).toContain(`href="${base}nuevas&amp;por=20"`);
  });

  it("más relevantes: los que solo coinciden en los productos van aparte", () => {
    const otra = {
      ...COMPRA,
      nog: "32227582",
      titulo: "QUÍMICOS Y DOSIFICADORES",
      enTitulo: false,
    };
    const html = pintar("q=cloro", { compras: [COMPRA, otra] });
    expect(html).toContain('aria-label="Concursos con «cloro» en el título"');
    expect(html).toContain("«cloro» aparece en sus productos, no en el título");
    expect(html.indexOf("compra-32146396")).toBeLessThan(
      html.indexOf("aparece en sus productos"),
    );
    expect(html.indexOf("compra-32227582")).toBeGreaterThan(
      html.indexOf("aparece en sus productos"),
    );
    // Con «Más recientes», una sola lista y el orden viaja en los enlaces.
    const recientes = pintar("q=cloro&orden=recientes", {
      compras: [COMPRA, otra],
    });
    expect(recientes).not.toContain("aparece en sus productos");
    expect(recientes).toContain("vista=nuevas&amp;orden=recientes");
    expect(recientes).toMatch(/<option value="recientes" selected="">/);
  });

  describe("una frase o varias alternativas", () => {
    it("el resumen: una frase como se escribió; con comas, «o»", () => {
      const cuenta = (q: string) =>
        /<p class="cuenta[^>]*>([^<]*)</.exec(
          pintar(`vista=todas&q=${q}`, { compras: [COMPRA] }),
        )?.[1];
      expect(cuenta("servicio de limpieza")).toBe(
        "41 concursos abiertos con «servicio de limpieza» en todo el país.",
      );
      expect(cuenta("cloro, escobas")).toBe(
        "41 concursos abiertos con «cloro» o «escobas» en todo el país.",
      );
      // Sin nada que buscar no se filtró: tampoco se dice.
      expect(cuenta(",")).toBe("41 concursos abiertos en todo el país.");
    });

    it("los títulos de la lista dicen lo mismo, sin las comas", () => {
      const html = pintar("q=cloro, escobas", {
        compras: [COMPRA, { ...COMPRA, nog: "32227582", enTitulo: false }],
      });
      expect(html).toContain(
        'aria-label="Concursos con «cloro» o «escobas» en el título"',
      );
      expect(html).toContain(
        "«cloro» o «escobas» aparece en sus productos, no en el título",
      );
      expect(html).toContain(
        "Pueden pedir cloro o escobas junto con otras cosas.",
      );
      expect(pintar("q=cloro, escobas&vista=nuevas")).toContain(
        "No hubo concursos nuevos de cloro o escobas desde ayer",
      );
    });

    it.each([
      [
        "mantenimiento ascensores",
        "Mantenimiento de ascensores",
        "Mantenimiento del edificio",
      ],
      ["5,000", "Compra de 5,000 unidades", "Lote 5"],
    ])(
      "%s puede coincidir entre el título y los productos",
      (frase, titulo, parcial) => {
        const completa = {
          ...COMPRA,
          titulo,
          coincide: [frase],
        };
        const mixta = {
          ...completa,
          nog: "32227582",
          titulo: parcial,
          enTitulo: false,
        };
        const html = pintar("q=" + frase, { compras: [completa, mixta] });
        expect(html).toContain("Coincidencias en la lista de productos");
        expect(html).toContain(
          "Algunos términos también pueden aparecer en el título.",
        );
        expect(html).not.toContain("«" + frase + "» aparece en sus productos");
      },
    );

    const AMPLIAR = "Buscar cualquiera de estas palabras";

    it("sin resultados, la frase ofrece sus palabras y conserva los filtros", () => {
      for (const vista of ["todas", "nuevas"]) {
        const html = pintar(
          `q=útiles de oficina&departamento=Petén&modalidad=cotizacion&vista=${vista}&orden=cierre`,
          { total: 0 },
          null,
          true,
          { ampliada: "útiles, oficina" },
        );
        const filtros = `departamento=Pet%C3%A9n&amp;modalidad=cotizacion&amp;vista=${vista}&amp;orden=cierre&amp;por=20`;
        expect(html).toContain(
          `href="/oportunidades?q=%C3%BAtiles%2C+oficina&amp;${filtros}">${AMPLIAR}: útiles, oficina</a>`,
        );
        expect(html.indexOf(AMPLIAR)).toBeLessThan(
          html.indexOf("Buscar en todas las modalidades"),
        );
      }
      // Con varias alternativas basta con que una sea de varias palabras.
      expect(
        pintar(
          "q=papel bond - carta, papel&vista=todas",
          { total: 0 },
          null,
          true,
          { ampliada: "papel, bond, carta" },
        ),
      ).toContain(`${AMPLIAR}: papel, bond, carta</a>`);
    });

    it("no ofrece ampliar cuando todavía hay abiertos", () => {
      expect(
        pintar("q=útiles de oficina&vista=nuevas", {}, null, true, {
          ampliada: "útiles, oficina",
        }),
      ).not.toContain(AMPLIAR);
    });

    it("en la bandeja de una alerta no va, y sus frases quedan enteras", () => {
      const alerta = {
        ver: "token",
        nombre: "Limpieza",
        frecuencia: "diaria",
        activa: true,
        respuestas: {},
      } as const;
      const palabras = ["agua y jabón", "cloro"];
      const deAlerta = (total: number) =>
        pintar(
          "vista=todas&q=agua y jabón, cloro",
          { total, compras: total === 0 ? [] : [COMPRA] },
          null,
          true,
          { alerta, palabras, ampliada: "agua, jabón, cloro" },
        );
      expect(deAlerta(1)).toContain(
        "1 concurso abierto con «agua y jabón» o «cloro» en todo el país.",
      );
      expect(deAlerta(0)).not.toContain(AMPLIAR);
    });
  });

  it("conserva los demás departamentos como casillas marcadas", () => {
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

  it("muestra los conteos de las modalidades", () => {
    const html = pintar("", {
      porModalidad: {
        todas: 41,
        "compra-directa": 12,
        cotizacion: 20,
        licitacion: 9,
        subasta: 0,
      },
    });
    expect(html).toContain("Todas <span>41</span>");
    expect(html).toContain("Compra directa <span>12</span>");
  });

  describe("filtro de modalidad", () => {
    const elegidas = (html: string) =>
      [...html.matchAll(/aria-current="true"[^>]*>([^<]+)</g)].map((m) =>
        m[1]?.trim(),
      );

    it("sin parámetro, «Todas»; la subasta no tiene botón", () => {
      const html = pintar("q=cloro", { compras: [COMPRA] });
      expect(elegidas(html)).toEqual(["Todas"]);
      const alerta = `href="/oportunidades/alerta?q=cloro${TODAS}&amp;desde=`;
      expect(html).toContain(alerta);
      expect(html.replace(alerta, "")).not.toContain("modalidad=subasta");
      expect(html).toContain(
        'href="/oportunidades?q=cloro&amp;modalidad=compra-directa&amp;vista=nuevas&amp;por=20"',
      );
    });

    it("la subasta sale si hay alguna o si está activa", () => {
      const filtro = (consulta: string, subasta: number) => {
        const html = pintar(consulta, {
          total: subasta,
          porModalidad: {
            todas: 41,
            "compra-directa": 12,
            cotizacion: 20,
            licitacion: 9,
            subasta,
          },
        });
        return /<nav class="fmod".*?<\/nav>/s.exec(html)![0];
      };
      expect(filtro("q=cloro", 0)).not.toContain("Subasta");
      const hay = filtro("q=cloro", 1);
      expect(hay).toContain("Subasta <span>1</span>");
      expect(elegidas(hay)).toEqual(["Todas"]);
      const activa = filtro("q=cloro&modalidad=subasta", 0);
      expect(activa).toContain("Subasta <span>0</span>");
      expect(elegidas(activa)).toEqual(["Subasta"]);
      expect(activa).toContain("Todas <span>41</span>");
    });

    it("se conserva al buscar, paginar, ordenar, cambiar de vista, abrir y crear la alerta", () => {
      const html = pintar(
        "q=cloro&modalidad=compra-directa&vista=todas&orden=recientes",
        { compras: [COMPRA] },
      );
      expect(elegidas(html)).toEqual(["Compra directa"]);
      expect(html).toContain(
        "41 concursos abiertos de compra directa con «cloro» en todo el país.",
      );
      // El formulario de búsqueda y el de orden.
      expect(
        html.match(
          /<input type="hidden" name="modalidad" value="compra-directa"\/>/g,
        ),
      ).toHaveLength(2);
      const base = "?q=cloro&amp;modalidad=compra-directa&amp;vista=";
      expect(html).toContain(
        `${base}todas&amp;orden=recientes&amp;pagina=2&amp;por=20"`,
      );
      expect(html).toContain(`${base}nuevas&amp;orden=recientes&amp;por=20"`);
      expect(html).toContain(`href="/oportunidades/32146396${base}todas`);
      expect(html).toContain(
        `href="/oportunidades/alerta?q=cloro&amp;modalidad=compra-directa&amp;desde=${encodeURIComponent("/oportunidades?q=cloro&modalidad=compra-directa&vista=todas&orden=recientes&por=20")}"`,
      );
    });

    it("en «Guardados» no está, y «Abiertos» conserva la modalidad", () => {
      const html = pintar(
        "vista=guardadas&modalidad=cotizacion",
        {},
        { ...PAGINA, total: 0 },
      );
      expect(html).not.toContain('class="fmod"');
      for (const vista of ["todas", "nuevas"]) {
        expect(html).toContain(
          `class="tab" href="/oportunidades?modalidad=cotizacion&amp;vista=${vista}&amp;por=20"`,
        );
      }
    });

    it("sin resultados, ofrece quitarla", () => {
      for (const vista of ["todas", "nuevas"]) {
        const html = pintar(`q=cloro&modalidad=cotizacion&vista=${vista}`, {
          total: 0,
        });
        expect(html).toMatch(
          new RegExp(
            `href="/oportunidades\\?q=cloro&amp;vista=${vista}&amp;por=20"[^>]*>Buscar en todas las modalidades`,
          ),
        );
      }
      expect(pintar("q=cloro&vista=todas", { total: 0 })).not.toContain(
        "todas las modalidades",
      );
      expect(pintar("q=cloro&modalidad=cotizacion&vista=nuevas")).toContain(
        "No hubo concursos nuevos de cloro en cotización desde ayer",
      );
    });
  });

  it("hoy no hay compras nuevas", () => {
    expect(pintar("q=cloro&vista=nuevas")).toContain(
      "No hubo concursos nuevos de cloro desde ayer a las 7:00 a. m. El día anterior llegaron 4.",
    );
    expect(pintar("q=cloro&vista=nuevas", { nuevasDiaAnterior: 0 })).toContain(
      "El día anterior tampoco llegaron.",
    );
  });

  it("guardadas: vacío y las que ya cerraron", () => {
    const vacia = { ...PAGINA, total: 0 };
    expect(pintar("vista=guardadas", {}, vacia)).toContain(
      "Todavía no guardas concursos.",
    );
    expect(pintar("vista=guardadas", {}, vacia)).toContain(
      "Se guardan solo en este navegador.",
    );
    expect(pintar("vista=todas")).not.toContain("solo en este navegador");
    expect(pintar("vista=guardadas&nog=1,2", {}, vacia)).toContain(
      "2 concursos guardados ya no están abiertos.",
    );
  });

  describe("el aviso para lectores de pantalla", () => {
    /** Lo que recibe el aviso y el texto de la página, con espacios normales. */
    function aviso(...args: Parameters<typeof pintar>) {
      const plano = (texto: string) => texto.replaceAll("\u00a0", " ");
      const html = pintar(...args);
      const props = vi.mocked(AvisoBandeja).mock.lastCall![0];
      return { ...props, frase: plano(props.frase), pantalla: plano(html) };
    }
    const filas = (n: number): CompraAbierta[] =>
      Array.from({ length: n }, (_, i) => ({ ...COMPRA, nog: String(i + 1) }));

    it("la región va vacía y antes del panel, que lleva aria-busy", () => {
      expect(pintar("", { compras: [COMPRA] })).toContain(
        '<div class="sr" role="status"><p></p></div><div id="panel-compras">',
      );
    });

    it.each<[string, string, Partial<PaginaAbiertas>]>([
      ["1 concurso abierto en todo el país.", "", { total: 1 }],
      ["2,471 concursos abiertos en todo el país.", "", { total: 2471 }],
      [
        "1 concurso nuevo de cotización en Guatemala y Petén.",
        "vista=nuevas&modalidad=cotizacion&departamento=Guatemala&departamento=Petén",
        { nuevas: 1 },
      ],
      [
        "No hay concursos abiertos con esta búsqueda.",
        "vista=todas&modalidad=subasta",
        { total: 0 },
      ],
      ["No hay concursos abiertos en los datos cargados.", "", { total: 0 }],
      [
        "«de la» no tiene palabras que se puedan buscar.",
        "vista=todas&q=de la",
        { total: 0, consultaVacia: true },
      ],
      [
        "No hubo concursos nuevos de cloro en cotización desde ayer a las 7:00 a. m. El día anterior llegó 1.",
        "q=cloro&modalidad=cotizacion&vista=nuevas",
        { nuevasDiaAnterior: 1 },
      ],
      [
        "1,200 compras casi iguales: misma unidad, mismo día y mismo título salvo el número.",
        "grupo=30576954",
        { filas: 1200, compras: filas(2) },
      ],
      [
        "Queda 1 compra abierta de este grupo.",
        "grupo=30576954",
        { filas: 1, compras: filas(1) },
      ],
      ["Estos concursos ya cerraron.", "grupo=30576954", {}],
    ])("«%s», como en la pantalla", (frase, consulta, pagina) => {
      const dicho = aviso(consulta, pagina);
      expect(dicho.frase).toBe(frase);
      expect(dicho.pantalla).toContain(frase);
      expect(dicho.nogs).toBeNull();
    });

    it.each([
      ["Todavía no guardas concursos.", "", 0],
      ["1 concurso guardado abierto.", "7", 1],
      ["2 concursos guardados abiertos.", "7,8", 2],
      ["1 concurso guardado ya no está abierto.", "7", 0],
      [
        "2 concursos guardados abiertos. 2 concursos guardados ya no están abiertos.",
        "7,8,9,10",
        2,
      ],
    ])("Guardados: «%s»", (frase, nogs, total) => {
      const dicho = aviso(
        `vista=guardadas&nog=${nogs}`,
        {},
        {
          ...PAGINA,
          total,
          compras: filas(total),
        },
      );
      expect(dicho.frase).toBe(frase);
      expect(dicho.nogs).toEqual(nogs === "" ? [] : nogs.split(","));
    });

    it("la clave cambia con lo que se busca, no con el orden ni la página", () => {
      const clave = (consulta: string, por = 10) =>
        aviso("q=cloro&vista=" + consulta, {}, null, true, { por }).clave;
      const base = clave("todas");
      expect(clave("todas&orden=recientes")).toBe(base);
      expect(clave("todas&pagina=3")).toBe(base);
      expect(clave("todas", 50)).toBe(base);
      // «Orden» manda los rubros como están en el formulario, no en la URL.
      const [salud, obra] = [
        "&rubro=Salud e insumos hospitalarios",
        "&rubro=Construcción y materiales afines",
      ];
      expect(clave("todas" + salud + obra)).toBe(clave("todas" + obra + salud));
      const otras = [
        "nuevas",
        "todas&modalidad=cotizacion",
        "todas&departamento=Petén",
        "todas&excluir=piscina",
        "todas" + salud,
        "todas&grupo=30576954",
      ];
      expect(new Set([base, ...otras.map((c) => clave(c))]).size).toBe(7);
    });
  });

  it("solo palabras comunes", () => {
    expect(pintar("q=de la", { total: 0, consultaVacia: true })).toContain(
      "no tiene palabras que se puedan buscar",
    );
  });
});
