import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { crearCliente } from "../packages/etl/src/postgres";
import { urlBase } from "./entorno";

/**
 * Gráficas de Plot en compras parecidas. 31947042 (real, en Evaluación) tiene 6
 * parecidas con el dato: monto, ofertas y días con gráfica.
 */
const NOG = "31947042";
const JADE = "#0B5D4D";

async function conGraficas(page: Page) {
  await page.goto(`/oportunidades/${NOG}`);
  const graficas = page.locator(".concurso .plot");
  await expect(graficas).toHaveCount(3);
  await expect(page.locator("#monto svg")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return graficas;
}

test("tres gráficas con nombre accesible que dice la mediana", async ({
  page,
}) => {
  const graficas = await conGraficas(page);
  for (const [i, grafica] of (await graficas.all()).entries()) {
    await page.locator(["#tab-monto", "#tab-dias", "#tab-ofertas"][i]!).click();
    await expect(grafica.locator("svg")).toBeVisible();
    await expect(grafica).toHaveAttribute("role", "img");
    await expect(grafica).toHaveAccessibleName(/mediana/);
    await expect(grafica.locator("svg")).toHaveAttribute("aria-hidden", "true");
  }
  await page.locator("#tab-monto").click();
  await expect(graficas.first().locator("svg")).toBeVisible();
  await expect(graficas.nth(0)).toHaveAccessibleName(
    "Monto adjudicado, 6 compras: mediana Q88,973; todas: Q88,973; la línea punteada es el límite de compra directa, Q90,000.",
  );
  // Un punto por compra (6 < 150) y las 5 más recientes en jade.
  const puntos = graficas.nth(0).locator('g[aria-label="dot"] circle');
  await expect(puntos).toHaveCount(6);
  const rellenos = await puntos.evaluateAll((cs) =>
    cs.map((c) => c.getAttribute("fill")?.toUpperCase()),
  );
  expect(rellenos.filter((f) => f === JADE)).toHaveLength(5);
  // Banda y mediana en su valor: la mediana cae sobre los puntos.
  const mediana = graficas.nth(0).locator('g[aria-label="rule"] line').first();
  const [linea, punto] = await Promise.all([
    mediana.boundingBox(),
    puntos.first().boundingBox(),
  ]);
  expect(
    Math.abs(linea!.x + linea!.width / 2 - (punto!.x + punto!.width / 2)),
  ).toBeLessThan(2);
  // Una sola leyenda para la sección, con el límite.
  await expect(page.locator("#monto .ley")).toHaveCount(1);
  await expect(page.locator("#monto .ley")).toContainText(
    "Límite de compra directa, Q90,000",
  );
});

for (const ancho of [320, 390, 768, 1000, 1440]) {
  test(`gráficas y etiquetas dentro de su caja a ${ancho}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "390", "recorre los cinco anchos");
    await page.setViewportSize({ width: ancho, height: 900 });
    const graficas = await conGraficas(page);
    for (const [i, grafica] of (await graficas.all()).entries()) {
      await page
        .locator(["#tab-monto", "#tab-dias", "#tab-ofertas"][i]!)
        .click();
      await expect(grafica.locator("svg")).toBeVisible();
      // Medido contra la caja de la gráfica, no contra la página.
      const fuera = await grafica.evaluate((caja) => {
        const c = caja.getBoundingClientRect();
        return [
          caja.querySelector("svg")!,
          ...Array.from(caja.querySelectorAll("svg text")),
        ].flatMap((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 &&
            (r.left < c.left - 0.5 || r.right > c.right + 0.5)
            ? [`${el.tagName} «${el.textContent}»`]
            : [];
        });
      });
      expect(fuera, `${ancho} px`).toEqual([]);
    }
    const { scroll, cliente } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      cliente: document.documentElement.clientWidth,
    }));
    expect(scroll).toBeLessThanOrEqual(cliente);
  });
}

test("las etiquetas de una gráfica no se enciman", async ({ page }) => {
  const graficas = await conGraficas(page);
  for (const [i, grafica] of (await graficas.all()).entries()) {
    await page.locator(["#tab-monto", "#tab-dias", "#tab-ofertas"][i]!).click();
    await expect(grafica.locator("svg")).toBeVisible();
    const encimadas = await grafica.evaluate((caja) => {
      const cajas = [...Array.from(caja.querySelectorAll("svg text"))]
        .map((t) => ({ t: t.textContent, r: t.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0);
      return cajas.flatMap((a, i) =>
        cajas
          .slice(i + 1)
          .filter(
            ({ r: b }) =>
              a.r.left < b.right - 1 &&
              b.left < a.r.right - 1 &&
              a.r.top < b.bottom - 1 &&
              b.top < a.r.bottom - 1,
          )
          .map((b) => `${a.t} / ${b.t}`),
      );
    });
    expect(encimadas).toEqual([]);
  }
});

test("tooltip con el mouse: el valor exacto, dentro de la gráfica", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "1440", "con mouse");
  const graficas = await conGraficas(page);
  await graficas.nth(0).locator('g[aria-label="dot"] circle').first().hover();
  const tip = graficas.nth(0).locator('g[aria-label="tip"] text');
  await expect(tip).toContainText("Q88,973");
  await expect(tip).toContainText("De las 5 más recientes");
  const [caja, globo] = await Promise.all([
    graficas.nth(0).boundingBox(),
    graficas.nth(0).locator('g[aria-label="tip"]').boundingBox(),
  ]);
  expect(globo!.x).toBeGreaterThanOrEqual(caja!.x - 0.5);
  expect(globo!.x + globo!.width).toBeLessThanOrEqual(
    caja!.x + caja!.width + 0.5,
  );
});

test.describe("al tocar", () => {
  test.use({ hasTouch: true });
  test("tooltip al tocar un punto y una barra", async ({ page }, info) => {
    test.skip(info.project.name !== "390", "en celular");
    const graficas = await conGraficas(page);
    await graficas.nth(0).locator('g[aria-label="dot"] circle').first().tap();
    await expect(
      graficas.nth(0).locator('g[aria-label="tip"] text'),
    ).toContainText("Q88,973");
    await page.locator("#tab-ofertas").click();
    await graficas.nth(2).locator('g[aria-label="bar"] rect').first().tap();
    await expect(
      graficas.nth(2).locator('g[aria-label="tip"] text'),
    ).toContainText("1 oferta: 6 de 6 compras (100 %)");
  });
});

test.describe("sin JS", () => {
  test.use({ javaScriptEnabled: false });
  test("cada cifra va en palabras en el HTML y la caja trae su alto", async ({
    page,
  }) => {
    await page.goto(`/oportunidades/${NOG}`);
    for (const id of ["compras", "ofertas", "datos", "dias", "monto"])
      await expect(page.locator("#" + id)).toBeVisible();
    await expect(page.locator("[role=tablist]:visible")).toHaveCount(0);
    await expect(page.locator(".ttl-b")).toBeHidden();
    expect(
      await page
        .locator("h1.ttl")
        .evaluate((h1) => h1.scrollHeight <= h1.clientHeight + 1),
    ).toBe(true);
    const trio = page.locator(".concurso");
    await expect(trio.locator(".lee")).toHaveText([
      "Todas: Q88,973. Punteada: límite de compra directa, Q90,000.",
      "Todas: 2 días.",
      "Todas: 1 oferta (6 de 6).",
    ]);
    await expect(trio.locator(".plot svg")).toHaveCount(0);
    for (const caja of await trio.locator(".plot").all()) {
      await expect(caja).toHaveAttribute("style", /^height:\s*\d+px/);
    }
  });
});

test("sin salto al cargar: cada caja mide lo mismo con y sin la gráfica", async ({
  page,
}) => {
  const graficas = await conGraficas(page);
  const altos = () =>
    graficas.evaluateAll((cajas) =>
      cajas.map((c) => c.getBoundingClientRect().height),
    );
  const tabla = () =>
    page.locator("section.par h2").evaluate((h) => h.getBoundingClientRect().y);
  const [con, yCon] = [await altos(), await tabla()];
  await graficas.evaluateAll((cajas) =>
    cajas.forEach((c) => c.querySelector("svg")?.remove()),
  );
  expect(await altos()).toEqual(con);
  expect(await tabla()).toBe(yCon);
});

for (const ruta of ["/", `/oportunidades/${NOG}`]) {
  test(`axe sin fallas con las gráficas: ${ruta}`, async ({ page }) => {
    await page.goto(ruta);
    if (ruta !== "/") {
      await expect(page.locator("#monto svg")).toBeVisible();
    }
    const { violations } = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      .analyze();
    expect(violations).toEqual([]);
  });
}

for (const ancho of [320, 390]) {
  test(`mediana y límite sin tocarse y dentro de su caja a ${ancho}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "390", "anchos de celular");
    await page.setViewportSize({ width: ancho, height: 900 });
    const graficas = await conGraficas(page);
    const etiquetas = await graficas.nth(0).evaluate((caja) => {
      const borde = caja.getBoundingClientRect();
      const r = Array.from(caja.querySelectorAll('g[aria-label="text"] text'))
        .filter((t) => /^(Mediana|Límite)/.test(t.textContent ?? ""))
        .map((t) => ({ t: t.textContent, r: t.getBoundingClientRect() }));
      return {
        textos: r.map((e) => e.t),
        fuera: r
          .filter(
            ({ r: e }) =>
              e.left < borde.left - 0.5 ||
              e.right > borde.right + 0.5 ||
              e.top < borde.top - 0.5,
          )
          .map((e) => e.t),
        tocan:
          r.length === 2 &&
          r[0]!.r.left < r[1]!.r.right &&
          r[1]!.r.left < r[0]!.r.right &&
          r[0]!.r.top < r[1]!.r.bottom &&
          r[1]!.r.top < r[0]!.r.bottom,
      };
    });
    // Angosto: «Límite Q90k» junto a la línea.
    expect(etiquetas.textos).toEqual(["Mediana Q88,973", "Límite Q90k"]);
    expect(etiquetas.fuera).toEqual([]);
    expect(etiquetas.tocan).toBe(false);
  });
}

test("el texto del límite tiene contraste de texto (4.5:1)", async ({
  page,
}) => {
  const graficas = await conGraficas(page);
  const color = await graficas
    .nth(0)
    .locator('g[aria-label="text"] text', { hasText: /^Límite/ })
    .evaluate((t) => getComputedStyle(t).fill);
  const [r, g, b] = color.match(/\d+/g)!.map(Number);
  const lineal = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luz = 0.2126 * lineal(r!) + 0.7152 * lineal(g!) + 0.0722 * lineal(b!);
  expect(1.05 / (luz + 0.05)).toBeGreaterThanOrEqual(4.5);
});

test("a 390, el final del detalle queda arriba de la barra de ofertar", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "390", "la barra es del celular");
  await page.goto(`/oportunidades/${NOG}`);
  await expect(page.locator(".bar")).toBeVisible();
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  const barra = (await page.locator(".bar").boundingBox())!;
  for (const zona of ["#monto .cifra", ".tbl.rec6"]) {
    const caja = (await page.locator(zona).boundingBox())!;
    expect(caja.y + caja.height, zona).toBeLessThanOrEqual(barra.y);
  }
});

// Todas de Q88,973: la escala no se acerca y queda como estaba.
test("la gráfica del fixture conserva su escala", async ({ page }, info) => {
  const monto = (await conGraficas(page)).first();
  await expect(monto).toHaveAttribute("style", /height:\s*143px/);
  await expect(monto.locator("svg text")).toHaveText([
    "Q85k",
    "Q90k",
    "Q95k",
    "Mediana Q88,973",
    info.project.name === "390" ? "Límite Q90k" : "Límite de compra directa",
  ]);
  await expect(page.locator("#monto .lee")).toHaveText(
    "Todas: Q88,973. Punteada: límite de compra directa, Q90,000.",
  );
});

test.describe("escala cercana", () => {
  // El fixture no trae montos juntos y distintos: las seis parecidas de
  // 31947042 toman aquí seis montos de la unidad del NOG 33118655, y al final
  // vuelven a los suyos. workers: 1, ninguna otra prueba los ve.
  const MONTOS = [89_760, 89_700, 61_600, 89_700, 89_950, 200_000];
  let antes: { id: string; amount_gtq: string }[] = [];
  const conBase = async <T>(
    trabajo: (db: ReturnType<typeof crearCliente>) => Promise<T>,
  ) => {
    const db = crearCliente(urlBase());
    await db.connect();
    try {
      return await trabajo(db);
    } finally {
      await db.end();
    }
  };
  const poner = (filas: { id: string; amount_gtq: string }[]) =>
    conBase((db) =>
      db.query(
        `UPDATE awards AS a SET amount_gtq = v.monto
         FROM unnest($1::bigint[], $2::numeric[]) AS v(id, monto)
         WHERE a.id = v.id`,
        [filas.map((f) => f.id), filas.map((f) => f.amount_gtq)],
      ),
    );

  test.beforeAll(async () => {
    antes = await conBase(
      async (db) =>
        (
          await db.query<{ id: string; amount_gtq: string }>(
            `SELECT a.id::text, a.amount_gtq::text
             FROM awards AS a JOIN tenders AS t ON t.nog = a.nog
             WHERE t.unit_gcuc = '52-154' ORDER BY a.id`,
          )
        ).rows,
    );
    expect(antes).toHaveLength(MONTOS.length);
    await poner(
      antes.map((f, i) => ({ id: f.id, amount_gtq: String(MONTOS[i]) })),
    );
  });
  test.afterAll(async () => {
    await poner(antes);
  });

  test("avisa las que quedan fuera, sin encimar textos ni desbordar", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "390", "recorre los seis anchos");
    for (const width of [320, 390, 768, 1000, 1200, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const monto = (await conGraficas(page)).first();
      await expect(page.locator("#monto .lee")).toContainText(
        "porque los montos están muy juntos. 1 compra queda por debajo de",
      );
      await expect(monto).toHaveAccessibleName(
        /fuera de la escala: 1 compra por debajo de Q[\d,]+ y 1 compra de más de Q[\d,]+\.$/,
      );
      await expect(monto.locator('g[aria-label="dot"] circle')).toHaveCount(4);
      const { textos, fuera, tocan, scroll } = await monto.evaluate((caja) => {
        const borde = caja.getBoundingClientRect();
        const cajas = Array.from(caja.querySelectorAll("svg text"))
          .map((t) => ({ t: t.textContent, r: t.getBoundingClientRect() }))
          .filter(({ r }) => r.width > 0);
        const lineas = Array.from(
          caja.querySelectorAll('g[aria-label="rule"] line, circle'),
        ).map((l) => ({ t: l.tagName, r: l.getBoundingClientRect() }));
        return {
          textos: cajas.map(({ t }) => t),
          fuera: cajas
            .filter(
              ({ r }) =>
                r.left < borde.left - 0.5 ||
                r.right > borde.right + 0.5 ||
                r.top < borde.top - 0.5,
            )
            .map(({ t }) => t),
          tocan: cajas.flatMap((a, i) =>
            [...cajas.slice(i + 1), ...lineas]
              .filter(
                ({ r: b }) =>
                  a.r.left < b.right - 1 &&
                  b.left < a.r.right - 1 &&
                  a.r.top < b.bottom - 1 &&
                  b.top < a.r.bottom - 1,
              )
              .map((b) => `${a.t} / ${b.t}`),
          ),
          scroll:
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        };
      });
      expect(textos).toContain("← 1 más baja");
      expect(textos).toContain("1 más alta →");
      const marcas = textos.filter((t) => /^Q/.test(t ?? ""));
      expect(new Set(marcas).size).toBe(marcas.length);
      expect(marcas.length).toBeGreaterThan(1);
      expect(fuera, `${width} px`).toEqual([]);
      expect(tocan, `${width} px`).toEqual([]);
      expect(scroll, `${width} px`).toBeLessThanOrEqual(0);
    }
  });

  test("axe sin fallas", async ({ page }) => {
    await conGraficas(page);
    const { violations } = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      .analyze();
    expect(violations).toEqual([]);
  });
});
