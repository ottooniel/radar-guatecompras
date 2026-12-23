import type { Parecidas, Plazo } from "@radar-guatecompras/core/estimacion";
import type {
  CompraAbierta,
  PaginaAbiertas,
} from "@radar-guatecompras/core/oportunidades";
import { leerBandeja } from "@radar-guatecompras/core/parametros";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => undefined, push: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));

import { Bandeja } from "./Bandeja";
import { FilaCompra, FilaGrupo, MontoTipico } from "./FilaCompra";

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
      "|Mediana · misma descripción|Q8,100|",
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
    [1, "|Pocas compras para estimar|1 compra parecida, por Q2,480.|"],
    [
      4,
      "|Pocas compras para estimar|4 compras parecidas, de Q2,480 a Q18,401.|",
    ],
  ])("%i", (n, esperado) => {
    expect(monto(parecidas(n))).toContain(esperado);
  });

  it("5 o más: la gráfica con la mediana y la mitad", () => {
    const html = renderToStaticMarkup(
      <MontoTipico parecidas={parecidas(5)} meses={5} />,
    );
    expect(texto(html)).toContain(
      "|Mediana · unidad y rubro|Q8,100|La mitad de 5 compras: Q5,900 a Q11,700. Escala propia: de Q0 a Q95k.|",
    );
    expect(html).toContain('role="img"');
    expect(html).toContain(
      'aria-label="Monto típico de compras de la misma unidad y rubro: mediana Q8,100; la mitad entre Q5,900 y Q11,700; la línea punteada es el límite de compra directa, Q90,000."',
    );
    // Sin escala común: la propia, con los extremos en palabras.
    expect(texto(html)).toContain("Escala propia: de Q0 a Q95k.");
    expect(html).toMatch(/class="plot" role="img"[^>]*style="height:22px"/);
  });

  it("con la escala común de la página no repite los extremos", () => {
    const html = renderToStaticMarkup(
      <MontoTipico
        parecidas={parecidas(5)}
        meses={5}
        escala={{ desde: 0, hasta: 94_500, limite: 90_000 }}
      />,
    );
    expect(html).not.toContain("Escala propia");
  });

  it("montos muy por encima del límite: sin la línea punteada", () => {
    const html = renderToStaticMarkup(
      <MontoTipico
        parecidas={{
          ...parecidas(5),
          mediana: "1500000",
          p25: "900000",
          p75: "2100000",
        }}
        meses={5}
      />,
    );
    expect(html).not.toContain("punteada");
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
    "|Compra directa|Fecha de cierre: consúltala en Guatecompras|NOG |32146396|Nuevo, publicado ayer|",
  );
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
    expect(plano(html)).toContain("|Compra directa|Cierra mañana, 8:00 a. m.|");
  });

  it.each([
    [false, CIERRE, "|Cierran mañana, 8:00 a. m.|"],
    [true, CIERRE, "|El primero cierra mañana, 8:00 a. m.|"],
    [false, null, "|Fecha de cierre: consúltala en Guatecompras|"],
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
  expect(grupo(false)).toContain("|Compra directa|Fecha de cierre");
  expect(grupo(true)).toContain("|Varias modalidades|Fecha de cierre");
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
        por={20}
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
    expect(html).toContain("Producto o servicio");
    expect(html).toContain("Dónde entregas");
    expect(html).toMatch(
      /href="\/oportunidades\/alerta">.*Recibir concursos por correo/,
    );
    expect(html).toContain("41 concursos abiertos en todo el país.");
    // La explicación del monto va una sola vez, al final.
    expect(html.match(/límite de compra directa/g)).toHaveLength(1);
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
    expect(html).toMatch(/<details class="bsq-todo" open="">/);
    expect(html).toContain('name="excluir" value="piscina"');
    expect(html).toContain(
      "Te escribimos cuando se publique una compra directa o una cotización con «cloro». Puedes agregar licitaciones.",
    );
    expect(html).toContain(
      'href="/oportunidades/alerta?q=cloro&amp;departamento=Guatemala&amp;departamento=Sacatep%C3%A9quez&amp;excluir=piscina"',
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

  it.each([
    [
      "q=construcción",
      "Recibir concursos por correo",
      "Te escribimos cuando se publique una compra directa o una cotización con «construcción». Puedes agregar licitaciones.",
    ],
    [
      "q=construcción&modalidad=licitacion",
      "Recibir estos concursos por correo",
      "Te escribimos cuando se publique uno nuevo con «construcción».",
    ],
    [
      "",
      "Recibir concursos por correo",
      "Escribe qué vendes y te escribimos cuando se publique un concurso nuevo.",
    ],
  ])("«%s»: Recibir promete lo que trae la alerta", (consulta, boton, nota) => {
    expect(texto(pintar(consulta, { compras: [COMPRA] }))).toContain(
      `|${boton}|${nota}|`,
    );
  });

  describe("filtro de modalidad", () => {
    const elegidas = (html: string) =>
      [...html.matchAll(/aria-current="true"[^>]*>([^<]+)</g)].map((m) => m[1]);

    it("sin parámetro, «Todas»; la subasta no tiene botón", () => {
      const html = pintar("q=cloro", { compras: [COMPRA] });
      expect(elegidas(html)).toEqual(["Todas"]);
      expect(html).not.toContain("modalidad=subasta");
      expect(html).toContain(
        'href="/oportunidades?q=cloro&amp;modalidad=compra-directa&amp;vista=nuevas&amp;por=20"',
      );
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
        'href="/oportunidades/alerta?q=cloro&amp;modalidad=compra-directa"',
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

  it("solo palabras comunes", () => {
    expect(pintar("q=de la", { total: 0, consultaVacia: true })).toContain(
      "no tiene palabras que se puedan buscar",
    );
  });
});
