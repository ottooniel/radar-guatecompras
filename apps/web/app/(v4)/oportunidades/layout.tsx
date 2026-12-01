import type { ReactNode } from "react";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import { leerAhora } from "@/lib/ahora";
import { cargaAtrasada } from "@/lib/fechas";
import "../../tokens.css";
import "../../v4.css";

export default async function LayoutOportunidades({
  children,
}: {
  children: ReactNode;
}) {
  const actualizacion = await leerActualizacionSegura();
  return (
    <MarcoV4
      modulo="op"
      actualizacion={actualizacion}
      atrasada={cargaAtrasada(actualizacion, leerAhora())}
    >
      {children}
    </MarcoV4>
  );
}
