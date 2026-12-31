import type { ReactNode } from "react";
import { TituloFijo } from "@/components/v4/TituloFijo";

export default function LayoutBandeja({ children }: { children: ReactNode }) {
  return (
    <>
      <TituloFijo texto="Oportunidades - Radar Guatecompras" />
      {children}
    </>
  );
}
