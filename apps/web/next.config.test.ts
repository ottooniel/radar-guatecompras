import { expect, it } from "vitest";
import nextConfig from "./next.config";

it("no anuncia que el servidor es Next", () => {
  expect(nextConfig.poweredByHeader).toBe(false);
});

it("todo el sitio manda las cabeceras de seguridad", async () => {
  const headers = nextConfig.headers;
  expect(headers).toBeTypeOf("function");
  if (headers === undefined) {
    return;
  }
  expect(await headers()).toEqual([
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        {
          key: "Referrer-Policy",
          value: "strict-origin-when-cross-origin",
        },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        {
          key: "Cross-Origin-Opener-Policy",
          value: "same-origin-allow-popups",
        },
        { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=()",
        },
      ],
    },
  ]);
});

it("ningún sitio puede incrustar Radar en un iframe", async () => {
  const reglas = (await nextConfig.headers?.()) ?? [];
  const cabeceras = new Map(
    reglas.flatMap((r) => r.headers.map((h) => [h.key, h.value] as const)),
  );
  expect(cabeceras.get("X-Frame-Options")).toBe("DENY");
  expect(cabeceras.get("Content-Security-Policy")).toBe(
    "frame-ancestors 'none'",
  );
});
