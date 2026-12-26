import { test, expect } from "@playwright/test";
import { revisar } from "./revisar-cierre";
const ABIERTA = "/oportunidades/28873629";
const CERRADA = "/oportunidades/30534224";
test("detalle abierto: la fecha arriba y la nota", async ({ page }) => {
  await page.goto(ABIERTA);
  await expect(page.locator(".hd")).toContainText(
    /Abierto, recibe ofertas.*Cierra el 26 nov, 9:00/s,
  );
  await expect(
    page.getByText("confírmala en Guatecompras antes de ofertar"),
  ).toBeVisible();
  await revisar(page, "detalle-abierto");
});

test("detalle cerrado: «Cerró el…» y sin invitar a ofertar", async ({
  page,
}) => {
  await page.goto(CERRADA);
  await expect(page.locator(".hd-acts")).toBeVisible();
  await expect(page.locator(".hd")).toContainText(/Cerró el 24 nov, 10:00/);
  await expect(page.locator(".hd")).toContainText(
    "Revisa en Guatecompras si hubo prórroga.",
  );
  await expect(page.getByRole("link", { name: /^Ofertar/ })).toHaveCount(0);
  await revisar(page, "detalle-cerrado");
});
