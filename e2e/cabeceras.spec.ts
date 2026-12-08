import { expect, test } from "@playwright/test";

const ESPERADAS = {
  "content-security-policy": "frame-ancestors 'none'",
  "cross-origin-opener-policy": "same-origin-allow-popups",
  "cross-origin-resource-policy": "same-origin",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
};

/** Respuestas reales del servidor, no solo next.config.ts. */
for (const [nombre, ruta, estado] of [
  ["página", "/analisis", 200],
  ["404", "/no-existe", 404],
  ["redirección", "/proceso/29921414", 308],
  ["API", "/api/salud", 200],
  ["CSV", "/analisis/csv?unidad=52-154", 200],
  ["sugerencias", "/analisis/sugerencias?campo=unidad&q=hosp", 200],
] as const) {
  test(`cabeceras de seguridad en ${nombre}`, async ({ request }, info) => {
    test.skip(info.project.name !== "1440", "no depende del ancho");
    const respuesta = await request.get(ruta, { maxRedirects: 0 });
    expect(respuesta.status()).toBe(estado);
    const cabeceras = respuesta.headers();
    for (const [clave, valor] of Object.entries(ESPERADAS)) {
      expect(cabeceras[clave], `${clave} en ${ruta}`).toBe(valor);
    }
  });
}

test("cabeceras de seguridad en un estático de /_next", async ({
  request,
}, info) => {
  test.skip(info.project.name !== "1440", "no depende del ancho");
  const html = await (await request.get("/analisis")).text();
  const ruta = /\/_next\/static\/[^"]+\.css/.exec(html)?.[0];
  expect(ruta).toBeDefined();
  const cabeceras = (await request.get(ruta!)).headers();
  for (const [clave, valor] of Object.entries(ESPERADAS)) {
    expect(cabeceras[clave], `${clave} en ${ruta}`).toBe(valor);
  }
});
