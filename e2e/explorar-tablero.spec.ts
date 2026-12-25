import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { esperarHidratacion } from "./hidratacion";

test("tablero, anchos, accesibilidad y entrada a Explorar", async ({
  page,
}) => {
  await page.goto("/analisis");
  await expect(page.locator(".indicadores strong")).toHaveCount(4);
  await esperarHidratacion(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("tab", { name: "Monto" }).click();
  await expect(page.locator("#mes-monto")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const grafica = page.locator("#mes-monto .mensual");
  for (const width of [320, 390, 768, 1000, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const cantidad of [5, 8]) {
      const medidas = await grafica.evaluate((caja, n) => {
        const columna = caja.firstElementChild!;
        caja.replaceChildren(
          ...Array.from({ length: n }, () => {
            const copia = columna.cloneNode(true) as HTMLElement;
            copia.querySelector("b")!.textContent = "Q2,089,419";
            return copia;
          }),
        );
        const cifras = Array.from(caja.querySelectorAll("b"));
        return {
          lineas: cifras.map((cifra) => {
            const rango = document.createRange();
            rango.selectNodeContents(cifra);
            return rango.getClientRects().length;
          }),
          filas: new Set(cifras.map((c) => c.getBoundingClientRect().top)).size,
          ancho: document.documentElement.scrollWidth,
          desplazable: caja.scrollWidth > caja.clientWidth,
        };
      }, cantidad);
      expect(medidas.lineas).toEqual(Array(cantidad).fill(1));
      expect(medidas.filas).toBe(1);
      expect(medidas.ancho).toBeLessThanOrEqual(width);
      if (width === 320 && cantidad === 8) {
        expect(medidas.desplazable).toBe(true);
        await grafica.focus();
        await expect(grafica).toBeFocused();
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual(
          [],
        );
      }
    }
  }
  await page.getByText("Ver todos los procesos", { exact: true }).click();
  await expect(page.locator("#panel-analisis")).toBeVisible();
});

test("los parámetros de campaña mantienen el tablero", async ({ page }) => {
  await page.goto("/analisis?utm_source=x");
  await expect(page.locator(".indicadores strong")).toHaveCount(4);
});

test("la unidad y su entidad no repiten «Municipalidad»", async ({ page }) => {
  for (const [ruta, filas] of [
    ["/analisis", ".tablero .unidad > div"],
    ["/analisis?pestana=unidad&por=50", ".exp .recs tbody td.t"],
  ] as const) {
    await page.goto(ruta);
    await expect(page.locator(filas).first()).toBeVisible();
    const textos = await page.locator(filas).allInnerTexts();
    const municipales = textos.filter((t) => t.startsWith("Municipalidad"));
    expect(municipales.length, ruta).toBeGreaterThan(0);
    for (const texto of municipales) {
      expect(texto).toMatch(/^Municipalidad \S/);
      expect(texto.match(/Municipalidad/g), texto).toHaveLength(1);
    }
  }
});

test("modalidad, descargas y enlaces conservan el filtro", async ({
  page,
  request,
}, info) => {
  await page.goto("/analisis");
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".fila-reparto span").last()).toBeVisible();
  await page.screenshot({
    path: `e2e/resultados/capturas/tablero-${info.project.name}.png`,
    fullPage: true,
    style: "nextjs-portal { display:none }",
  });
  const publicada = await page
    .locator(".fila-reparto span")
    .first()
    .innerText();
  await page.getByRole("combobox", { name: "Modalidad" }).click();
  await page.getByRole("option", { name: publicada, exact: true }).click();
  await page.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(page).toHaveURL(/tablero=./);
  await expect(page.locator(".unidad a").first()).toHaveAttribute(
    "href",
    /modalidad=/,
  );
  const enlaces = page.locator(".tablero a[download]");
  await expect(enlaces).toHaveCount(5);
  for (const a of await enlaces.all()) {
    const url = await a.getAttribute("href");
    expect(new URL(url!, page.url()).searchParams.get("tablero")).toEqual(
      publicada,
    );
    const res = await request.get(url!);
    expect(res.status()).toBe(200);
    const texto = await res.text();
    expect(texto).not.toContain(".. Modalidad:");
    expect(texto).toContain("CC BY 4.0");
    expect(texto).toContain("Modalidad: " + publicada);
    if (url?.includes("bloque=meses")) {
      expect(texto).toContain("incompleto");
      expect(texto).toContain(",sí");
    }
  }
  for (const q of [
    "bloque=otro",
    "bloque=meses&bloque=meses",
    "bloque=meses&q=a",
  ]) {
    expect((await request.get("/analisis/tablero/csv?" + q)).status()).toBe(
      400,
    );
  }
});

test("«Modalidad»: teclado, clic afuera, foco y nombre corregido", async ({
  page,
}) => {
  await page.goto("/analisis");
  const lista = page.getByRole("listbox");
  const modalidad = page.getByRole("combobox", { name: "Modalidad" });
  await expect(modalidad).toBeVisible();
  await esperarHidratacion(page, "#tablero");
  await expect(page.locator(".tablero select:visible")).toHaveCount(0);

  await modalidad.focus();
  await page.keyboard.press("ArrowDown");
  await expect(lista).toBeVisible();
  // El check va solo en la elegida, y el lector ya la oye por aria-selected.
  const check = lista.locator("svg");
  await expect(check).toHaveCount(1);
  await expect(check).toHaveAttribute("aria-hidden", "true");
  await expect(
    lista.getByRole("option", { selected: true }).locator("svg"),
  ).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .exclude("nextjs-portal")
    .analyze();
  expect(violations).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.keyboard.press("Escape");
  await expect(lista).toBeHidden();
  await expect(modalidad).toBeFocused();

  // Clic en algo que no recibe foco: el foco vuelve al disparador.
  await modalidad.click();
  await expect(lista).toBeVisible();
  await page.locator("h1").click();
  await expect(lista).toBeHidden();
  await expect(modalidad).toBeFocused();
  // En otro control, el foco es de ese control.
  await modalidad.click();
  await page.getByLabel("Qué buscas").click();
  await expect(lista).toBeHidden();
  await expect(page.getByLabel("Qué buscas")).toBeFocused();

  await modalidad.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(modalidad).toBeFocused();
  await expect(modalidad).not.toContainText("Todas las modalidades");
  await page.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(page).toHaveURL(/tablero=./);
  await expect(page.locator(".unidad a").first()).toHaveAttribute(
    "href",
    /modalidad=/,
  );
});

test("el enlace directo conserva el cálculo a la vista al llegar las cifras", async ({
  page,
}) => {
  test.setTimeout(180000);
  for (let i = 0; i < 5; i++) {
    await page.goto("/analisis#calc");
    await expect(page.locator(".indicadores")).toBeVisible();
    await esperarHidratacion(page);
    await expect(page.locator("#calc h2")).toBeInViewport();
    await page.goto("about:blank");
  }
});

test("una modalidad sin fechas ofrece Explorar y el tablero completo", async ({
  page,
}) => {
  const modalidad = "Adquisición Directa por Ausencia de Oferta";
  await page.goto("/analisis?" + new URLSearchParams({ tablero: modalidad }));
  await expect(
    page.getByText(
      "No hay procesos con días en evaluación para esta modalidad.",
    ),
  ).toBeVisible();
  await expect(page.getByText("Explorar esta modalidad")).toHaveAttribute(
    "href",
    "/analisis?" + new URLSearchParams({ modalidad }),
  );
  await expect(page.locator(".indicadores")).toHaveCount(0);
});
