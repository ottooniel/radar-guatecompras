import { expect, test } from "@playwright/test";

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "390", "no depende del ancho");
});

const canonica = (html: string) => {
  const url = /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];
  // Sin SITIO_URL va relativa. La base solo sirve para leerla.
  return url === undefined ? null : new URL(url, "http://localhost").pathname;
};
const noindex = (html: string) =>
  /<meta name="robots" content="[^"]*noindex/.test(html);

test("el sitemap solo trae páginas indexables, con su canonical", async ({
  request,
}) => {
  const respuesta = await request.get("/sitemap.xml");
  expect(respuesta.status()).toBe(200);
  const rutas = [
    ...(await respuesta.text()).matchAll(/<loc>([^<]+)<\/loc>/g),
  ].map(([, url]) => new URL(url!).pathname);
  expect(rutas).toEqual(["/", "/privacidad", "/terminos"]);
  for (const ruta of rutas) {
    const html = await (await request.get(ruta)).text();
    expect(noindex(html), ruta).toBe(false);
    expect(canonica(html), ruta).toBe(ruta);
  }
});

test("las páginas con noindex lo conservan y su canonical va sin filtros", async ({
  request,
}) => {
  for (const [ruta, sin] of [
    ["/oportunidades?departamento=Escuintla", "/oportunidades"],
    ["/oportunidades/25454005?q=a", "/oportunidades/25454005"],
    ["/analisis?pestana=procesos", "/analisis"],
    ["/analisis/proceso/29921414", "/analisis/proceso/29921414"],
  ] as const) {
    const html = await (await request.get(ruta)).text();
    expect(noindex(html), ruta).toBe(true);
    expect(canonica(html), ruta).toBe(sin);
  }
});

test("Inicio conserva su og:title", async ({ request }) => {
  expect(await (await request.get("/")).text()).toContain(
    '<meta property="og:title" content="Radar Guatecompras: las compras públicas de Guatemala"',
  );
});

test("og:image de 1200 × 630 en todas las páginas públicas", async ({
  request,
}) => {
  for (const ruta of ["/", "/terminos", "/oportunidades", "/analisis"]) {
    const html = await (await request.get(ruta)).text();
    const url = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1];
    expect(url, ruta).toBeDefined();
    expect(html).toContain('<meta property="og:image:width" content="1200"');
    const { pathname, search } = new URL(url!, "http://localhost");
    const imagen = await request.get(pathname + search);
    expect(imagen.headers()["content-type"]).toBe("image/png");
  }
});
