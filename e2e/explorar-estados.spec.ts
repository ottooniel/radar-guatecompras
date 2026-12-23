import { test, expect } from "@playwright/test";
import { probarCarga, redLenta, msHastaOcupada } from "./carga";
test("explorar en red lenta: quitar un filtro marca los resultados al instante", async ({
  page,
}) => {
  await page.goto("/analisis?unidad=52-154");
  await expect(
    page
      .getByRole("navigation", { name: "Agrupar resultados" })
      .getByRole("link")
      .first(),
  ).toBeVisible();
  await redLenta(page);
  const ms = await msHastaOcupada(
    page,
    page.getByRole("link", { name: "Quitar filtro Unidad" }),
    "resultados",
  );
  expect(ms).toBeLessThan(200);
  await expect(page).toHaveURL(/\/analisis\?pestana=procesos$/, {
    timeout: 15_000,
  });
});

test("explorar en red lenta: la pestaña marca los resultados al instante", async ({
  page,
}) => {
  await page.goto("/analisis?pestana=procesos");
  await expect(
    page
      .getByRole("navigation", { name: "Agrupar resultados" })
      .getByRole("link")
      .first(),
  ).toBeVisible();
  await redLenta(page);
  const ms = await msHastaOcupada(
    page,
    page
      .getByRole("navigation", { name: "Agrupar resultados" })
      .getByRole("link", { name: /unidad/i }),
    "resultados",
  );
  expect(ms).toBeLessThan(200);
});

probarCarga("explorar", "/analisis?pestana=procesos");
