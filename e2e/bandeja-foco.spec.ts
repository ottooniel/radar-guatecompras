/**
 * El foco cuando desaparece de la lista lo que se pulsó (#128): pasa a un lugar
 * cercano, nunca a <body>, y al quitar un guardado se oye cuántos quedan.
 */
import { expect, test, type Page } from "@playwright/test";
import { escuchar, seOye } from "./avisos";
import { esperarHidratacion } from "./hidratacion";

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "1440", "no depende del ancho");
});

const ABIERTOS = "31 concursos abiertos en todo el país.";
const GRUPO =
  "20 compras casi iguales: misma unidad, mismo día y mismo título salvo el número.";
const MEJORAMIENTO = "5 concursos abiertos con «mejoramiento» en todo el país.";
const AMPLIADA =
  "20 concursos abiertos con «cloro» o «supervision» en todo el país.";

const activa = (page: Page) =>
  page
    .getByRole("navigation", { name: "Qué concursos ver" })
    .locator('[aria-current="page"]');

async function abrir(page: Page, ruta: string) {
  await page.goto(ruta);
  await esperarHidratacion(page, ".tab");
  await escuchar(page);
  // Lo que cambie antes se junta con la carga (avisos.ts).
  await page.waitForTimeout(200);
}

/** Las navegaciones del cliente tardan: da tiempo de mover el foco. */
const lento = (page: Page) =>
  page.route(/_rsc=/, async (pedido) => {
    await new Promise((listo) => setTimeout(listo, 800));
    await pedido.continue();
  });

for (const [enlace, ruta, aviso, conEscrito] of [
  ["Ver los 20", "/oportunidades", GRUPO, GRUPO],
  [
    "Ver todos los concursos",
    "/oportunidades?grupo=30576679",
    ABIERTOS,
    MEJORAMIENTO,
  ],
  // El grupo ya cerró.
  [
    "Ver todos los concursos",
    "/oportunidades?grupo=30534224",
    ABIERTOS,
    MEJORAMIENTO,
  ],
  [
    "Buscar cualquiera de estas palabras: cloro, supervision",
    "/oportunidades?q=cloro+supervision",
    AMPLIADA,
    AMPLIADA,
  ],
  ["Ir a la primera página", "/oportunidades?pagina=9", null, MEJORAMIENTO],
  [
    "Ver todos los abiertos",
    "/oportunidades?modalidad=licitacion&vista=nuevas",
    "5 concursos abiertos de licitación en todo el país.",
    null,
  ],
  [
    "Buscar en todas las modalidades",
    "/oportunidades?modalidad=subasta",
    ABIERTOS,
    MEJORAMIENTO,
  ],
  [
    "Ver todos los concursos abiertos",
    "/oportunidades?q=zzzxq",
    ABIERTOS,
    ABIERTOS,
  ],
] as const) {
  test(`«${enlace}» desde ${ruta} deja el foco en la pestaña`, async ({
    page,
  }) => {
    const pulsar = () =>
      page.getByRole("link", { name: enlace, exact: true }).press("Enter");
    for (const [escrito, dicho] of [
      ["", aviso],
      ["mejoramiento", conEscrito],
    ] as const) {
      await abrir(page, ruta);
      if (escrito !== "") {
        await page.getByLabel("Producto, servicio o NOG").fill(escrito);
      }
      if (dicho === null) {
        await pulsar();
      } else {
        await seOye(page, pulsar, dicho);
      }
      await expect(activa(page)).toBeFocused();
    }
    // Quien pasa a otro control mientras carga se queda en él.
    await abrir(page, ruta);
    await lento(page);
    await pulsar();
    const orden = page.getByRole("combobox", { name: "Orden" });
    await orden.focus();
    await expect(page).not.toHaveURL((url: URL) => url.href.endsWith(ruta));
    await page.waitForTimeout(300);
    await expect(orden).toBeFocused();
  });
}

test.describe("quitar un guardado", () => {
  const guardada = (page: Page) =>
    page.getByRole("button", { name: /^Guardada:/ });

  /** Guarda los `n` primeros, más los NOG de `cerrados`, y abre «Guardados». */
  async function conGuardados(page: Page, n: number, cerrados: string[] = []) {
    await page.goto("/oportunidades");
    await page.evaluate(
      ([n, cerrados]) => {
        const nogs = Array.from(document.querySelectorAll("li.it"))
          .slice(0, n)
          .map((li) => li.id.replace("compra-", ""));
        localStorage.setItem(
          "radar:guardadas",
          JSON.stringify([...nogs, ...cerrados]),
        );
      },
      [n, cerrados] as const,
    );
    await abrir(page, "/oportunidades?vista=guardadas");
    await expect(guardada(page)).toHaveCount(n);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.oido)).toEqual([]);
  }
  const nombre = (page: Page, i: number) =>
    guardada(page).nth(i).getAttribute("aria-label");
  const quedaEn = async (page: Page, etiqueta: string | null) =>
    expect(page.locator(":focus")).toHaveAttribute("aria-label", etiqueta!);

  test("el del medio, el último, el primero y el único: el foco pasa al vecino", async ({
    page,
  }) => {
    await conGuardados(page, 4);
    const [a, , c] = [
      await nombre(page, 0),
      await nombre(page, 1),
      await nombre(page, 2),
    ];
    const d = await nombre(page, 3);
    const quitar = (i: number) => () => guardada(page).nth(i).press("Enter");
    // El segundo pasa al que le sigue.
    await seOye(page, quitar(1), "3 concursos guardados abiertos.");
    await quedaEn(page, c);
    // El último, al anterior.
    await expect(guardada(page).nth(2)).toHaveAttribute("aria-label", d!);
    await seOye(page, quitar(2), "2 concursos guardados abiertos.");
    await quedaEn(page, c);
    // Desde donde quedó, sin buscar otra vez el botón.
    await seOye(
      page,
      () => page.keyboard.press("Enter"),
      "1 concurso guardado abierto.",
    );
    await quedaEn(page, a);
    await seOye(page, quitar(0), "No quedan concursos guardados.");
    await expect(page.getByText("Todavía no guardas concursos.")).toBeVisible();
    await expect(activa(page)).toBeFocused();
    await expect(activa(page)).toHaveText(/^Guardados\s*0$/);
  });

  test("con otros que ya cerraron, también los cuenta", async ({ page }) => {
    // El 1 no existe: para la bandeja ya no está abierto.
    await conGuardados(page, 2, ["1"]);
    await seOye(
      page,
      () => guardada(page).first().press("Enter"),
      "1 concurso guardado abierto. 1 concurso guardado ya no está abierto.",
    );
    await expect(guardada(page)).toBeFocused();
    await seOye(
      page,
      () => guardada(page).press("Enter"),
      "1 concurso guardado ya no está abierto.",
    );
    await expect(activa(page)).toBeFocused();
  });

  test("dos seguidos antes de que llegue la lista: una vez, el número final", async ({
    page,
  }) => {
    await conGuardados(page, 4);
    const d = await nombre(page, 3);
    await lento(page);
    await seOye(
      page,
      async () => {
        await guardada(page).nth(1).press("Enter");
        // Al quitarla, su nombre pasa a «Guardar:»: la tercera queda segunda.
        await guardada(page).nth(1).press("Enter");
      },
      "2 concursos guardados abiertos.",
    );
    await quedaEn(page, d);
  });

  test("quitar otro en cuanto llega la lista: no se dice el número anterior", async ({
    page,
  }) => {
    await conGuardados(page, 2);
    let pedidos = 0;
    await page.route(/_rsc=/, async (pedido) => {
      // La segunda lista tarda más que el aviso de la primera.
      await new Promise((listo) => setTimeout(listo, pedidos++ ? 850 : 0));
      await pedido.continue();
    });
    await seOye(
      page,
      () =>
        page.evaluate(() => {
          const lista = document.querySelector("ol.items")!;
          const quitar = () =>
            lista.querySelector<HTMLElement>("button[aria-pressed]")!.click();
          new MutationObserver((_, vigia) => {
            vigia.disconnect();
            quitar();
          }).observe(lista, { childList: true });
          quitar();
        }),
      "No quedan concursos guardados.",
    );
  });

  test("deshacer la segunda baja antes de oír la primera: dice los que quedan", async ({
    page,
  }) => {
    await conGuardados(page, 2);
    let pedidos = 0;
    await page.route(/_rsc=/, async (pedido) => {
      await new Promise((listo) => setTimeout(listo, pedidos++ ? 850 : 0));
      await pedido.continue();
    });
    await seOye(
      page,
      () =>
        page.evaluate(() => {
          const lista = document.querySelector("ol.items")!;
          const pulsar = () =>
            lista.querySelector<HTMLElement>("button[aria-pressed]")!.click();
          new MutationObserver((_, vigia) => {
            vigia.disconnect();
            pulsar();
            setTimeout(pulsar, 300);
          }).observe(lista, { childList: true });
          pulsar();
        }),
      "1 concurso guardado abierto.",
    );
    await expect(guardada(page)).toHaveCount(1);
  });

  test("Atrás entre dos «Guardados» no mueve el foco a otra fila", async ({
    page,
    context,
  }) => {
    await conGuardados(page, 1);
    const pestana = page.getByRole("link", { name: /^Guardados/ });
    await page.getByLabel("Producto, servicio o NOG").fill("cloro");
    await pestana.press("Enter");
    await expect(page).toHaveURL(/q=cloro/);
    // Otra ventana guarda uno más.
    const otra = await context.newPage();
    await otra.goto("/privacidad");
    await otra.evaluate(() => {
      const nogs = JSON.parse(localStorage.getItem("radar:guardadas")!);
      localStorage.setItem(
        "radar:guardadas",
        JSON.stringify(
          ["32146396", "29956382", "28873629"]
            .filter((nog) => !nogs.includes(nog))
            .slice(0, 1)
            .concat(nogs),
        ),
      );
    });
    await expect(guardada(page)).toHaveCount(2);
    const nueva = await page.evaluate(
      () => JSON.parse(localStorage.getItem("radar:guardadas")!)[0],
    );
    await page.locator(`#compra-${nueva} button`).focus();
    // Atrás trae primero la lista de antes, con uno solo.
    await lento(page);
    await page.goBack();
    await expect(guardada(page)).toHaveCount(1);
    await page.waitForTimeout(300);
    await expect(page.locator("li.it :focus")).toHaveCount(0);
    await expect(guardada(page)).toHaveCount(2);
    await expect(page.locator("li.it :focus")).toHaveCount(0);
  });

  test("quitar y volver a guardar antes de que llegue la lista no pierde el foco", async ({
    page,
  }) => {
    await conGuardados(page, 1);
    let soltar = () => {};
    const retenida = new Promise<void>((listo) => (soltar = listo));
    await page.route(/_rsc=/, async (pedido) => {
      await retenida;
      await pedido.continue();
    });
    const pedida = page.waitForRequest(/_rsc=/);
    await guardada(page).press("Enter");
    await pedida;
    await page.locator("li.it .it-sv button").press("Enter");
    // Llega primero la lista sin él y luego la que lo trae otra vez.
    const sinEl = page.waitForURL((url) => !url.searchParams.has("nog"));
    soltar();
    await sinEl;
    await page.waitForURL((url) => url.searchParams.has("nog"));
    await expect(guardada(page)).toHaveCount(1);
    await expect(page.locator(":focus")).toHaveCount(1);
  });

  test("con «Buscar en guardados», el vecino es uno que se ve", async ({
    page,
  }) => {
    await conGuardados(page, 3);
    const nogs = await page.locator("li.it .nog .num").allInnerTexts();
    await page.getByLabel("Buscar en guardados").fill(nogs[1]!);
    await expect(guardada(page)).toHaveCount(1);
    await guardada(page).press("Enter");
    await expect(page.locator("li.it")).toHaveCount(2);
    await expect(activa(page)).toBeFocused();
  });

  test("quien pasa a otro control, o vuelve Atrás, se queda donde estaba", async ({
    page,
  }) => {
    await conGuardados(page, 2);
    await lento(page);
    await guardada(page).first().press("Enter");
    const campo = page.getByLabel("Buscar en guardados");
    await campo.focus();
    await expect(page.locator("li.it")).toHaveCount(1);
    await page.waitForTimeout(300);
    await expect(campo).toBeFocused();

    await page.unrouteAll({ behavior: "ignoreErrors" });
    await abrir(page, "/oportunidades");
    await page.getByRole("link", { name: /^Guardados/ }).press("Enter");
    await expect(activa(page)).toHaveText(/^Guardados/);
    await expect(guardada(page)).toHaveCount(1);
    await lento(page);
    await guardada(page).press("Enter");
    await page.goBack();
    await expect(activa(page)).toHaveText(/^Abiertos/);
    await page.waitForTimeout(1200);
    await expect(page.locator(":focus")).toHaveCount(0);
  });

  test("desde Abiertos el botón no desaparece: el foco sigue y no se dice nada", async ({
    page,
  }) => {
    await abrir(page, "/oportunidades");
    const boton = page.locator("li.it .it-sv button").first();
    await boton.press("Enter");
    await expect(boton).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(300);
    await seOye(page, () => boton.press("Enter"));
    await expect(boton).toHaveAttribute("aria-pressed", "false");
    await expect(boton).toBeFocused();
  });
});
