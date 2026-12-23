import { test, expect } from "@playwright/test";
import { probarCarga, redLenta, msHastaOcupada } from "./carga";
test("bandeja en red lenta: la pestaña marca la lista al instante", async ({
  page,
}) => {
  await page.goto("/oportunidades");
  await expect(
    page
      .getByRole("navigation", { name: "Qué concursos ver" })
      .getByRole("link", { name: /Guardados\s*\d+/ }),
  ).toBeVisible();
  await redLenta(page);
  const ms = await msHastaOcupada(
    page,
    page
      .getByRole("navigation", { name: "Qué concursos ver" })
      .getByRole("link", { name: /Nuevos/ }),
    "panel-compras",
  );
  expect(ms).toBeLessThan(200);
  // Al llegar la página nueva, la lista deja de estar ocupada.
  await expect(page).toHaveURL(/vista=nuevas/, { timeout: 15_000 });
  await expect(page.locator("#panel-compras")).not.toHaveAttribute(
    "aria-busy",
    "true",
  );
});

probarCarga("bandeja", "/oportunidades");
