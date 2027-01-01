import type { ReactNode } from "react";
import { OlvidarLlegada } from "@/components/v4/ExplorarCliente";
import { TituloFijo } from "@/components/v4/TituloFijo";

export default function LayoutExplorar({ children }: { children: ReactNode }) {
  return (
    <>
      <TituloFijo texto="Análisis - Radar Guatecompras" />
      <OlvidarLlegada />
      {children}
    </>
  );
}
