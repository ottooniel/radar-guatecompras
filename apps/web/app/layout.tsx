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
    "Búsqueda de procesos de compra pública de Guatecompras. Datos abiertos OCDS, licencia CC BY 4.0.",
};

/**
 * Solo fuentes y documento. Cada grupo de rutas trae su marco y sus estilos:
 * (v3) la búsqueda actual con globals.css, (v4) las vistas nuevas con tokens.css.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" className={`${titulo.variable} ${texto.variable}`}>
      <body>{children}</body>
    </html>
  );
}
