import { alertasAbiertas } from "@/lib/env";
import { DisponibilidadAlertas } from "@/components/v4/AlertasPie";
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
});

const texto = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--fuente-texto",
  display: "swap",
  // next/font no trae métricas de respaldo para esta fuente: sin esto avisa
  // en cada compilación y de todos modos no las genera.
  adjustFontFallback: false,
  fallback: ["Verdana", "Arial", "sans-serif"],
});

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: "Radar Guatecompras",
    template: "%s - Radar Guatecompras",
  },
  description:
    "Compras públicas de Guatemala, a tiempo y en claro. Datos abiertos OCDS de Guatecompras, licencia CC BY 4.0.",
};

/** Solo fuentes y documento. Cada vista trae MarcoV4 y tokens.css. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" className={`${titulo.variable} ${texto.variable}`}>
      <body>
        <DisponibilidadAlertas abiertas={alertasAbiertas()}>
          {children}
        </DisponibilidadAlertas>
      </body>
    </html>
  );
}
