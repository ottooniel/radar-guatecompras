import { alertasAbiertas, leerSitioUrl } from "@/lib/env";
import { DisponibilidadAlertas } from "@/components/v4/AlertasPie";
import { AnuncioDeRuta } from "@/components/v4/AnuncioDeRuta";
import type { Metadata } from "next";
import { Archivo, Atkinson_Hyperlegible_Next } from "next/font/google";
import type { ReactNode } from "react";

// v6.2: Archivo (con ancho variable) para títulos y cifras; Atkinson
// Hyperlegible Next para el texto.
const titulo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--fuente-titulo",
  display: "swap",
  // El respaldo de next/font es uno solo, sin peso ni ancho: los titulares
  // salían angostos y crecían al llegar la fuente. Los de aquí, en tokens.css.
  adjustFontFallback: false,
  fallback: ["Archivo-Arial", "Archivo-Roboto", "Archivo-Resto"],
});

const texto = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--fuente-texto",
  display: "swap",
  // next/font no trae métricas de respaldo para esta fuente: sin esto avisa
  // en cada compilación y de todos modos no las genera. Van en tokens.css.
  adjustFontFallback: false,
  fallback: [
    "Atkinson-Arial",
    "Atkinson-Roboto",
    "Verdana",
    "Arial",
    "sans-serif",
  ],
});

export const dynamic = "force-dynamic";

/**
 * Función y no constante: SITIO_URL se lee en cada petición (`next build`
 * corre sin ella). Base del canonical de cada página y de opengraph-image.png.
 */
export function generateMetadata(): Metadata {
  return {
    metadataBase: leerSitioUrl(),
    title: {
      default: "Radar Guatecompras",
      template: "%s - Radar Guatecompras",
    },
    description:
      "Compras públicas de Guatemala, a tiempo y en claro. Datos abiertos OCDS de Guatecompras, licencia CC BY 4.0.",
    openGraph: {
      type: "website",
      locale: "es_GT",
      siteName: "Radar Guatecompras",
    },
  };
}

/** Solo fuentes y documento. Cada vista trae MarcoV4 y tokens.css. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" className={`${titulo.variable} ${texto.variable}`}>
      <body>
        <DisponibilidadAlertas abiertas={alertasAbiertas()}>
          {children}
        </DisponibilidadAlertas>
        <AnuncioDeRuta />
      </body>
    </html>
  );
}
