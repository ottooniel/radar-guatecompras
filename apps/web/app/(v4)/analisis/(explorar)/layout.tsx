import type { ReactNode } from "react";
import { TituloFijo } from "@/components/v4/TituloFijo";

export default function LayoutExplorar({ children }: { children: ReactNode }) {
  return (
    <>
      <TituloFijo texto="Análisis - Radar Guatecompras" />
      {children}
    </>
  );
}
