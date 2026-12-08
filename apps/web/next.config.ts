import type { NextConfig } from "next";

const CABECERAS_SEGURIDAD = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // Lo mismo que X-Frame-Options para navegadores que ya solo miran CSP.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  // Aísla la ventana de otras pestañas sin romper los enlaces externos.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  // Otros sitios no pueden incrustar nuestras respuestas (CSV, API).
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pg"],
  transpilePackages: ["@radar-guatecompras/core"],
  async headers() {
    return [{ source: "/:path*", headers: CABECERAS_SEGURIDAD }];
  },
};

export default nextConfig;
