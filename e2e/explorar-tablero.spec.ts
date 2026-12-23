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
  for (const width of [320, 390, 768, 1000, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const cantidad of [5, 8]) {
      const cabe = await page
        .locator("#mes-n .mensual")
        .evaluate((grafica, n) => {
          const muestra = grafica.cloneNode(false) as HTMLElement;
          const columna = grafica.firstElementChild!;
          for (let i = 0; i < n; i++) muestra.append(columna.cloneNode(true));
          grafica.after(muestra);
          const resultado =
            muestra.scrollWidth <= muestra.clientWidth &&
            new Set(
              Array.from(
                muestra.children,
                (c) => c.getBoundingClientRect().top,
              ),
            ).size === 1;
          muestra.remove();
          return resultado;
        }, cantidad);
      expect(cabe).toBe(true);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.getByRole("tab", { name: "Monto" }).click();
  await expect(page.locator("#mes-monto")).toBeVisible();
  await page.getByText("Ver todos los procesos", { exact: true }).click();
  await expect(page.locator("#panel-analisis")).toBeVisible();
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
  const modalidad = await page
    .getByLabel("Modalidad", { exact: true })
    .selectOption({ label: publicada });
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
      modalidad[0],
    );
    const res = await request.get(url!);
    expect(res.status()).toBe(200);
    const texto = await res.text();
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
    page.getByText(/Esta modalidad no publica las fechas/),
  ).toBeVisible();
  await expect(page.getByText("Explorar esta modalidad")).toHaveAttribute(
    "href",
    "/analisis?" + new URLSearchParams({ modalidad }),
  );
  await expect(page.locator(".indicadores")).toHaveCount(0);
});
