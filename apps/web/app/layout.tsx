import type { Metadata } from "next";
import { Bricolage_Grotesque, Public_Sans } from "next/font/google";
import type { ReactNode } from "react";

const titulo = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--fuente-titulo",
  display: "swap",
});

const texto = Public_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--fuente-texto",
  display: "swap",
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
      <body>{children}</body>
    </html>
  );
}
