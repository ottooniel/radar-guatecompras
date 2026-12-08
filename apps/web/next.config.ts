import type { NextConfig } from "next";

const CABECERAS_SEGURIDAD = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // Única CSP del sitio: solo prohíbe que otro sitio nos meta en un iframe
  // (lo mismo que X-Frame-Options, para navegadores que ya solo miran CSP).
  // No hay CSP de scripts todavía; si se agrega, va aquí o en proxy.ts.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  // Una ventana de otro sitio que abra Radar no puede tocar la nuestra por
  // window.opener. «allow-popups» deja que las ventanas que abrimos nosotros
  // (Guatecompras, WhatsApp) sigan funcionando si algún día se quita
  // noopener; same-origin las cortaría sin avisar.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  // Otro sitio no puede cargar nuestras respuestas con <script>, <img> o
  // fetch no-cors (CSV, API, estáticos). Las páginas propias no cambian.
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
