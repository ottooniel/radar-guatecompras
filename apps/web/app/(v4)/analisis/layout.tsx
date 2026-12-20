import type { ReactNode } from "react";
import { BarraAnalisis } from "@/components/v4/BarraAnalisis";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import { leerAhora } from "@/lib/ahora";
import { cargaAtrasada } from "@/lib/fechas";
import "../../tokens.css";
import "../../v4.css";

export default async function LayoutAnalisis({
  children,
}: {
  children: ReactNode;
}) {
  const actualizacion = await leerActualizacionSegura();
  return (
    <MarcoV4
      modulo="an"
      actualizacion={actualizacion}
      atrasada={cargaAtrasada(actualizacion, leerAhora())}
    >
      <BarraAnalisis />
      {children}
    </MarcoV4>
  );
}
